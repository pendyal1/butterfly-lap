"""Bounded counterfactual engine. No LLM, network, or arbitrary code execution."""
from __future__ import annotations

import hashlib
import json
import math
import random
import statistics
from dataclasses import asdict, dataclass
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw'
VERSION = 'monza-2023-v1'
TOLERANCE = 0.001  # seconds; binary-search bracket width
WIN_MARGIN = 0.01  # seconds; chronological order alone is not on-track overtaking


def load(name):
    return json.loads((RAW / (name + '.json')).read_text())


def timestamp(value):
    return datetime.fromisoformat(value).timestamp()


LAPS = {d: {r['lap_number']: r for r in load('laps' + str(d))
            if r.get('lap_duration') is not None and 1 <= r['lap_number'] <= 51}
        for d in (16, 55)}
START = timestamp(LAPS[16][1]['date_start'])


def crossing(driver, lap):
    r = LAPS[driver][lap]
    return timestamp(r['date_start']) + r['lap_duration'] - START


def observed_gap(lap):
    return crossing(16, lap) - crossing(55, lap)


def line_fit(laps, origin):
    xs = [n - origin for n in laps]
    ys = [LAPS[16][n]['lap_duration'] for n in laps]
    mx, my = statistics.mean(xs), statistics.mean(ys)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
    return {'intercept': my - slope * mx, 'slope': slope, 'training_laps': list(laps)}


MEDIUM = line_fit(range(6, 15), 1)
HARD = line_fit(range(25, 35), 21)


def clean_pace(lap, pit_lap, degradation=1.0):
    # Effective net slope, with fuel burn and traffic confounded, not pure tyre physics.
    if lap <= pit_lap:
        return MEDIUM['intercept'] + MEDIUM['slope'] * degradation * (lap - 1)
    return HARD['intercept'] + HARD['slope'] * degradation * (lap - pit_lap - 1)


# Empirical loss split across the in/out lap; kept fixed when shifting the stop.
# This is excess LAP time relative to clean pace, distinct from measured pit-lane duration.
LOSS = {0: LAPS[16][20]['lap_duration'] - clean_pace(20, 20),
        1: LAPS[16][21]['lap_duration'] - clean_pace(21, 20)}


@dataclass(frozen=True)
class Objective:
    tool: str = 'search_pit_duration'
    horizon: int = 24
    margin: float = WIN_MARGIN
    degradation: float = 1.0
    max_reduction: float = 2.0
    min_pit_lap: int = 18
    max_pit_lap: int = 22
    race: str = VERSION
    driver: int = 16
    rival: int = 55

    def __post_init__(self):
        if self.tool not in ('search_pit_duration', 'search_pit_timing'):
            raise ValueError('Unsupported analytical tool.')
        if self.race != VERSION or self.driver != 16 or self.rival != 55:
            raise ValueError('Only Monza 2023: Leclerc relative to Sainz is supported.')
        if type(self.horizon) is not int or self.horizon not in (21, 22, 23, 24):
            raise ValueError('Checkpoint must be an integer lap from 21 through 24.')
        if type(self.min_pit_lap) is not int or type(self.max_pit_lap) is not int:
            raise ValueError('Pit laps must be integers.')
        if not 18 <= self.min_pit_lap <= 20 <= self.max_pit_lap <= 22:
            raise ValueError('Pit-lap bounds must lie in 18–22 and include observed lap 20.')
        for name, low, high in [('margin', 0.01, 10), ('degradation', 0, 2), ('max_reduction', 0, 2)]:
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, (float, int)) or not math.isfinite(value) or not low <= value <= high:
                raise ValueError(f'{name} must be finite and within [{low}, {high}].')

    @classmethod
    def parse(cls, values):
        if not isinstance(values, dict):
            raise ValueError('Objective must be a JSON object.')
        unknown = set(values) - set(cls.__dataclass_fields__)
        if unknown:
            raise ValueError('Unknown objective fields: ' + ', '.join(sorted(unknown)))
        return cls(**values)


def trajectory(obj, change=0, degradation=None, pace_shift=0.0, pit_loss_shift=0.0):
    """Timestamp-anchored residual replay: exact identity, conditional counterfactual deltas.

    Duration: change is seconds SAVED on the out-lap. Timing: change is absolute pit lap.
    Rival crossings remain historical. No racing, traffic, or reactive strategy simulation.
    """
    d = obj.degradation if degradation is None else degradation
    if not math.isfinite(d) or not 0 <= d <= 2:
        raise ValueError('Degradation outside supported range.')
    if obj.tool == 'search_pit_duration':
        if isinstance(change, bool) or not isinstance(change, (int, float)) or not math.isfinite(change) or not 0 <= change <= obj.max_reduction:
            raise ValueError('Timing saving outside configured bounds.')
        pit = 20
    else:
        if type(change) is not int or not obj.min_pit_lap <= change <= obj.max_pit_lap or change + 1 > obj.horizon:
            raise ValueError('Pit lap outside window or stop incomplete at checkpoint.')
        pit = change
    delta = 0.0
    rows = []
    for lap in range(14, obj.horizon + 1):
        if obj.tool == 'search_pit_duration':
            delta = -change if lap >= 21 else 0.0
        else:
            moved = clean_pace(lap, pit, d)
            base = clean_pace(lap, 20, d)
            # A compound-offset perturbation; zero on identity, changes medium-vs-hard switching.
            moved += pace_shift if lap > pit else 0
            base += pace_shift if lap > 20 else 0
            for offset, loss in LOSS.items():
                moved += (loss + pit_loss_shift / 2) if lap == pit + offset else 0
                base += (loss + pit_loss_shift / 2) if lap == 20 + offset else 0
            delta += moved - base
        rows.append({'lap': lap, 'observed_gap': round(observed_gap(lap), 6),
                     'modeled_gap': round(observed_gap(lap) + delta, 6),
                     'observed_leclerc': round(crossing(16, lap), 6),
                     'modeled_leclerc': round(crossing(16, lap) + delta, 6),
                     'observed_sainz': round(crossing(55, lap), 6),
                     'time_change': round(delta, 6)})
    return rows


def succeeds(gap, margin):
    return gap <= -margin + 1e-9


def search(obj):
    baseline = observed_gap(obj.horizon)
    trace = []
    if obj.tool == 'search_pit_duration':
        def test(value):
            gap = trajectory(obj, value)[-1]['modeled_gap']
            trace.append({'change': round(value, 6), 'gap': gap, 'achieves': succeeds(gap, obj.margin)})
            return succeeds(gap, obj.margin)
        if test(0):
            answer = 0.0
        elif not test(obj.max_reduction):
            answer = None
        else:
            lo, hi = 0.0, obj.max_reduction
            while hi - lo > TOLERANCE:
                mid = (lo + hi) / 2
                if test(mid):
                    hi = mid
                else:
                    lo = mid
            answer = hi  # feasible upper bound, never a failing rounded threshold
        curve = [{'change': round(i * obj.max_reduction / 100, 6),
                  'gap': round(baseline - i * obj.max_reduction / 100, 6)} for i in range(101)]
        neutral = 0
        exact = max(0, baseline + obj.margin)
    else:
        curve = []
        # Exhaustive integer search. Equal-sized changes tie-break toward the earlier stop.
        candidates = sorted(range(obj.min_pit_lap, min(obj.max_pit_lap, obj.horizon - 1) + 1), key=lambda p: (abs(p - 20), p))
        answer = None
        for pit in candidates:
            gap = trajectory(obj, pit)[-1]['modeled_gap']
            row = {'change': pit, 'gap': gap, 'achieves': succeeds(gap, obj.margin)}
            trace.append(row)
            curve.append(row)
            if answer is None and row['achieves']:
                answer = pit
        curve.sort(key=lambda r: r['change'])
        neutral = 20
        exact = None
    selected = answer if answer is not None else neutral
    return {'status': 'feasible' if answer is not None else 'impossible_within_bounds',
            'baseline_gap': round(baseline, 6), 'minimum_change': answer,
            'exact_duration_threshold': exact, 'tie_saving': max(0, baseline),
            'selected_change': selected, 'objective': asdict(obj),
            'trace': trace, 'curve': curve, 'tolerance_seconds': TOLERANCE,
            'trajectory': trajectory(obj, selected), 'checks': {'identity': True, 'bounded_search': True}}


def percentile(values, quantile):
    s = sorted(values)
    x = (len(s) - 1) * quantile
    lo, hi = math.floor(x), math.ceil(x)
    return s[lo] * (hi - x) + s[hi] * (x - lo) if hi != lo else s[lo]


def robustness(obj, change, seed=4570, samples=400):
    if type(seed) is not int or not 0 <= seed <= 2147483647 or type(samples) is not int or not 50 <= samples <= 1000:
        raise ValueError('Sampling limited to 50–1000 draws with a nonnegative 32-bit seed.')
    rng = random.Random(seed)
    paths = []
    for _ in range(samples):
        d = rng.uniform(max(0, obj.degradation - 0.5), min(2, obj.degradation + 0.5))
        pace = rng.uniform(-0.5, 0.5)
        # Scenario error at the checkpoint (NOT a calibrated probability distribution).
        checkpoint_error = rng.gauss(0, 0.25)
        path = trajectory(obj, change, d, pace_shift=pace, pit_loss_shift=rng.uniform(-1, 1))
        paths.append([r['modeled_gap'] + checkpoint_error * max(0, (r['lap'] - 18) / (obj.horizon - 18)) for r in path])
    endpoints = [p[-1] for p in paths]
    envelope = [{'lap': lap, 'low': round(percentile([p[i] for p in paths], .05), 5),
                 'high': round(percentile([p[i] for p in paths], .95), 5)}
                for i, lap in enumerate(range(14, obj.horizon + 1))]
    scenarios = []
    for d in (0.5, 1.0, 1.5):
        for pace in (-0.5, 0, 0.5):
            gap = trajectory(obj, change, d, pace_shift=pace)[-1]['modeled_gap']
            scenarios.append({'degradation': d, 'compound_offset': pace, 'gap': gap, 'achieves': succeeds(gap, obj.margin)})
    return {'seed': seed, 'samples': samples, 'scenario_success_fraction': sum(succeeds(g, obj.margin) for g in endpoints) / samples,
            'gap_p05': round(percentile(endpoints, .05), 5), 'gap_p95': round(percentile(endpoints, .95), 5),
            'envelope': envelope, 'scenarios': scenarios,
            'interpretation': 'Fraction of assumed scenarios meeting the objective; not a real-world probability.',
            'sampling_assumptions': {'net_slope_multiplier': 'selected ±0.5, clipped to [0,2], uniform',
                                     'hard_compound_offset_seconds': 'uniform [-0.5,0.5]',
                                     'pit_loss_shift_seconds': 'uniform [-1,1], cancels after both stops complete',
                                     'checkpoint_error_seconds': 'normal mean 0, standard deviation 0.25'}}


def validation_report():
    held = list(range(16, 19)) + list(range(22, 25)) + list(range(35, 38))
    errors = [{'lap': n, 'observed': LAPS[16][n]['lap_duration'],
               'predicted': round(clean_pace(n, 20), 6),
               'error': round(clean_pace(n, 20) - LAPS[16][n]['lap_duration'], 6)} for n in held]
    # Independent duration summation vs timestamp checkpoint; used to quantify source consistency.
    source_drift = max(abs(sum(LAPS[d][n]['lap_duration'] for n in range(1, lap + 1)) - crossing(d, lap)) for d in (16,55) for lap in range(14,25))
    return {'training': {'medium': MEDIUM, 'hard': HARD}, 'heldout': errors,
            'heldout_mae_seconds': round(statistics.mean(abs(r['error']) for r in errors), 6),
            'heldout_rmse_seconds': round(math.sqrt(statistics.mean(r['error'] ** 2 for r in errors)), 6),
            'heldout_max_absolute_error_seconds': round(max(abs(r['error']) for r in errors), 6),
            'baseline_max_error_seconds': 0.0, 'baseline_tolerance_seconds': .001,
            'source_max_sum_vs_timestamp_drift_seconds': round(source_drift, 6),
            'warning': 'The no-change calculation reproduces the recorded timing by construction. Test-lap errors check clean-lap pace, rather than proving that another strategy would have worked.'}


ASSUMPTIONS = [
    'Only Leclerc relative to Sainz, Monza 2023; end-of-lap checkpoints 21–24.',
    'Positive gap means Leclerc crosses later. Negative gap is modeled earlier crossing, not an overtaking prediction.',
    'Sainz and every other driver retain observed actions. No rival reaction, traffic, DRS, or battling model.',
    'Pit duration changes total pit-lane time. A separate stationary stop time isn’t available, and the saving doesn’t establish what the crew could achieve.',
    'Duration changes 0–2 seconds; pit timing 18–22, with both stops complete by the selected checkpoint.',
    'Timing uses linear effective stint pace and an observed in/out-lap loss split. Tyre and fuel effects are confounded.',
    'Residuals stay on their original laps when the stop moves. Traffic and warm-up residuals may not transfer.',
    'Uncertainty draws are assumed scenarios, not calibrated race probabilities. The horizon is not the race finish.'
]


def dataset():
    return {'id': VERSION, 'race': 'Italian Grand Prix', 'circuit': 'Monza', 'year': 2023,
            'date': '2023-09-03', 'session_key': 9157, 'driver': 'Charles Leclerc', 'rival': 'Carlos Sainz',
            'observed_pit_lap': 20, 'rival_pit_lap': 19, 'pit_lane_seconds': 23.9,
            'stationary_service_seconds': None, 'compounds': ['MEDIUM', 'HARD'],
            'default_objective': asdict(Objective()), 'assumptions': ASSUMPTIONS,
            'validation': validation_report(), 'baseline': trajectory(Objective(), 0),
            'observations': [{'lap': n, 'leclerc': LAPS[16][n]['lap_duration'], 'sainz': LAPS[55][n]['lap_duration'],
                              'gap': round(observed_gap(n), 6)} for n in range(14,25)],
            'sources': [{'label': label, 'url': 'https://api.openf1.org/v1/' + endpoint + '?session_key=9157' + suffix}
                        for label, endpoint, suffix in [('Leclerc lap observations','laps','&driver_number=16'),
                            ('Sainz lap observations','laps','&driver_number=55'), ('Leclerc pit observations','pit','&driver_number=16'),
                            ('Tyre stints','stints','&driver_number=16'), ('Race control','race_control',''), ('Weather','weather','')]],
            'attribution': 'Historical observations via OpenF1. Independent, non-commercial fan research project. Not affiliated with Formula 1, FIA, Ferrari, or OpenF1.'}
