"""Bounded regression, diagnostics and chronological backtesting tools.

All numerical work is authored Python. The specialist cannot supply code, formulas,
training rows, coefficients or scores. Fits are retrospective and race-specific.
"""
from __future__ import annotations
import math
import statistics as stats
from functools import lru_cache

MODEL_VERSION = 'pace-v1'
FAMILIES = ('stint_linear', 'ridge_linear', 'ridge_quadratic')
OPTIONAL = ('track_temp', 'air_temp', 'wind_speed', 'gap_ahead_prior')
DRY = ('SOFT', 'MEDIUM', 'HARD', 'SUPERSOFT', 'ULTRASOFT', 'HYPERSOFT')


def finite(value):
    return not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(value)


def feature_rows(session):
    """Features known at lap start; never join a future weather/traffic observation."""
    raw = session['laps']
    by_lap = {}
    for row in raw:
        if finite(row.get('crossing')):
            by_lap.setdefault(row['lap'], []).append(row['crossing'])
    weather = sorted((w for w in session.get('weather', []) if finite(w.get('time'))), key=lambda w:w['time'])
    rows = []
    for original in raw:
        r = dict(original)
        # Provider tyre life includes earlier use of the same tyre set; no inferred
        # age is passed off as an actual observation.
        r['age'] = r.get('tyre_life')
        start = r.get('start')
        w = next((w for w in reversed(weather) if finite(start) and 0 <= start-w['time'] <= 180), {})
        for name in ('track_temp', 'air_temp', 'wind_speed'):
            r[name] = w.get(name)
        r['rainfall'] = w.get('rainfall')
        previous = next((x for x in raw if x['driver']==r['driver'] and x['lap']==r['lap']-1), {})
        t = previous.get('crossing')
        ahead = [x for x in by_lap.get(r['lap']-1, []) if finite(t) and x < t-1e-6]
        r['gap_ahead_prior'] = min(30., t-max(ahead)) if ahead else (30. if finite(t) else None)
        r['clean'] = (r.get('accurate') is not False and not r.get('generated') and not r.get('deleted') and r.get('track_status')=='1'
            and r.get('compound') in DRY and r.get('rainfall') is not True and r['lap']>1
            and finite(r.get('duration')) and r['duration']>0 and finite(r.get('age')) and r['age']>=0
            and finite(r.get('crossing')) and finite(r.get('start'))
            and r.get('pit_in') is None and not r.get('pit_marker') and r.get('pit_out') is None
            and not previous.get('pit_marker') and previous.get('pit_in') is None)
        rows.append(r)
    return rows


def solve(matrix, rhs):
    """Small pivoted linear solve; ridge bounds the conditioning of the design."""
    n = len(rhs)
    a = [list(row)+[value] for row, value in zip(matrix, rhs)]
    for j in range(n):
        pivot = max(range(j,n), key=lambda i:abs(a[i][j]))
        a[j], a[pivot] = a[pivot], a[j]
        if abs(a[j][j]) < 1e-10:
            raise ValueError('Regression design is singular.')
        scale = a[j][j]
        a[j] = [v/scale for v in a[j]]
        for i in range(n):
            if i != j:
                factor = a[i][j]
                a[i] = [x-factor*y for x,y in zip(a[i],a[j])]
    return [r[-1] for r in a]


def vector(row, spec):
    compound = row['compound']
    age = row['age']
    values = [row['lap']]
    for c in spec['compounds']:
        values.extend([float(compound==c), age if compound==c else 0.])
        if spec['quadratic']:
            values.append(age*age if compound==c else 0.)
    values.extend(float(row['driver']==d) for d in spec['drivers'])
    values.extend(row.get(k) if finite(row.get(k)) else spec['medians'][k] for k in spec['optional'])
    return values


def ridge_fit(rows, family, profile):
    if len(rows)<30:
        raise ValueError('Need at least 30 clean whole-field training laps.')
    optional = [k for k in OPTIONAL if profile=='context' and sum(finite(r.get(k)) for r in rows)/len(rows)>=.95
                and len({r[k] for r in rows if finite(r.get(k))})>=3]
    spec = {'compounds':sorted({r['compound'] for r in rows}), 'drivers':sorted({r['driver'] for r in rows}),
            'quadratic':family=='ridge_quadratic', 'optional':optional,
            'medians':{k:stats.median(r[k] for r in rows if finite(r.get(k))) for k in optional}}
    names = ['race_lap_proxy']
    for c in spec['compounds']:
        names += [f'compound:{c}',f'age:{c}']+([f'age_squared:{c}'] if spec['quadratic'] else [])
    names += [f'driver:{d}' for d in spec['drivers']]+optional
    x = [vector(r,spec) for r in rows]
    means = [stats.mean(col) for col in zip(*x)]
    scales = [max(stats.pstdev(col),1.) for col in zip(*x)]
    z = [[(v-m)/s for v,m,s in zip(row,means,scales)] for row in x]
    target_mean = stats.mean(r['duration'] for r in rows)
    n = len(names)
    gram = [[sum(row[i]*row[j] for row in z)+(10. if i==j else 0.) for j in range(n)] for i in range(n)]
    rhs = [sum(row[i]*(r['duration']-target_mean) for row,r in zip(z,rows)) for i in range(n)]
    coefficients = solve(gram,rhs)
    return {'family':family,'spec':spec,'means':means,'scales':scales,'coefficients':coefficients,
            'target_mean':target_mean,'feature_names':names,'alpha':10.,'training_rows':len(rows),
            'age_ranges':{c:[min(r['age'] for r in rows if r['compound']==c),max(r['age'] for r in rows if r['compound']==c)] for c in spec['compounds']}}


def predict(fit,row):
    if row['compound'] not in fit['spec']['compounds'] or row['driver'] not in fit['spec']['drivers']:
        raise ValueError('Driver or compound absent from the training fold.')
    return fit['target_mean']+sum(b*(x-m)/s for b,x,m,s in zip(fit['coefficients'],vector(row,fit['spec']),fit['means'],fit['scales']))


def linear_predict(training,row):
    # Matching driver and stint: the honest simple comparator for each fold.
    train = [r for r in training if r['driver']==row['driver'] and r.get('stint')==row.get('stint')]
    if len(train)<4:
        raise ValueError('Need four prior clean laps in this stint.')
    mx,my = stats.mean(r['lap'] for r in train),stats.mean(r['duration'] for r in train)
    denominator = sum((r['lap']-mx)**2 for r in train)
    if denominator<=0:
        raise ValueError('Degenerate baseline fit.')
    return my+sum((r['lap']-mx)*(r['duration']-my) for r in train)/denominator*(row['lap']-mx)


def metrics(errors):
    if not errors:
        return {'n':0,'mae':None,'rmse':None,'bias':None}
    values = [r['error'] for r in errors]
    return {'n':len(values),'mae':stats.mean(abs(x) for x in values),
            'rmse':math.sqrt(stats.mean(x*x for x in values)),'bias':stats.mean(values)}


def build_folds(rows,case):
    folds=[]
    d=case['driver_info']['number'];p=case['pit']
    compounds={case['laps'][d][p]['compound'],case['laps'][d][p+1]['compound']}
    target_all=sorted([r for r in rows if r['driver']==d and r['compound'] in compounds and r.get('stint') is not None],key=lambda r:r['lap'])
    if len(target_all)<15:return folds
    # A single final temporal holdout for the race. Later-stint selection laps
    # must never influence a model evaluated on an earlier-stint "test" block.
    final_start=target_all[int(len(target_all)*.8)]['lap']
    blocks=[]
    for stint in sorted({r['stint'] for r in target_all}):
        target=[r for r in target_all if r['stint']==stint]
        if len(target)<10:continue
        a,b=max(5,int(len(target)*.6)),max(7,int(len(target)*.8))
        if b>=len(target)-1:continue
        blocks.append(('selection',stint,[r for r in target[a:b] if r['lap']<final_start]))
    for stint in sorted({r['stint'] for r in target_all if r['lap']>=final_start}):
        blocks.append(('test',stint,[r for r in target_all if r['stint']==stint and r['lap']>=final_start]))
    for role,stint,tests in blocks:
        if tests:
            cutoff=min(r['lap'] for r in tests)-1  # one whole lap embargo
            first_start=min(r['start'] for r in tests)
            training=[r for r in rows if r['lap']<cutoff and r['crossing']<first_start]
            if len([r for r in training if r['driver']==d and r.get('stint')==stint])>=4:
                folds.append({'role':role,'stint':stint,'cutoff':cutoff,'train':training,'test':tests})
    return folds


def fit_pace_regressions(case_id,feature_profile='context'):
    """Allowlisted tool 1. Fit fixed candidate families; no arbitrary feature/code input."""
    return _bundle(case_id,feature_profile)['fit_report']


def backtest_pace_models(case_id,feature_profile='context'):
    """Allowlisted tool 2. Time-ordered forecasts, immutable splits and diagnostics."""
    return _bundle(case_id,feature_profile)['report']


@lru_cache(maxsize=24)
def _bundle(case_id,profile):
    from app.race_data import get_case
    if type(profile) is not str or profile not in ('core','context'):
        raise ValueError('Feature profile must be core or context.')
    case=get_case(case_id)
    if not case['audit']['capabilities']['search_pit_timing']['supported']:
        raise ValueError('This window does not support pace modeling.')
    all_rows=feature_rows(case['session'])
    clean=[r for r in all_rows if r['clean']]
    folds=build_folds(clean,case)
    fits={}
    candidates=[]
    for family in FAMILIES:
        selection=[];test=[];fold_reports=[]
        for fold in folds:
            errors=[]
            try:
                fit=None if family=='stint_linear' else ridge_fit(fold['train'],family,profile)
                for r in fold['test']:
                    y=linear_predict(fold['train'],r) if fit is None else predict(fit,r)
                    errors.append({'driver':r['driver'],'lap':r['lap'],'stint':r['stint'],
                                   'observed':r['duration'],'predicted':y,'error':y-r['duration']})
            except ValueError:
                errors=[]
            (selection if fold['role']=='selection' else test).extend(errors)
            fold_reports.append({'role':fold['role'],'stint':fold['stint'],
                'train_max_lap':max((r['lap'] for r in fold['train']),default=None),
                'test_min_lap':min(r['lap'] for r in fold['test']), 'test_max_lap':max(r['lap'] for r in fold['test']),
                'train_max_crossing':max((r['crossing'] for r in fold['train']),default=None),
                'test_min_start':min(r['start'] for r in fold['test']),
                'training_rows':len(fold['train']),**metrics(errors)})
        final_fit=None
        if family!='stint_linear':
            try:final_fit=ridge_fit(clean,family,profile)
            except ValueError:pass
        fits[family]=final_fit
        candidates.append({'model':family,'selection':metrics(selection),'test':metrics(test),
            'folds':fold_reports,'selection_predictions':selection,'test_predictions':test,
            'features':final_fit['feature_names'] if final_fit else ['lap progression','separate stint intercepts'],
            'fit_available':family=='stint_linear' or final_fit is not None})
    baseline=candidates[0]
    eligible=['stint_linear'];recommended='stint_linear'
    for c in candidates[1:]:
        f=fits[c['model']];domain_ok=True
        # Check the actual candidate grid before a model can enter a search.
        # The only permitted tyre-age extrapolation is the ±2-lap intervention.
        try:
            d=case['driver_info']['number'];p=case['pit']
            local={r['lap']:r for r in all_rows if r['driver']==d}
            typical=stats.median(r['duration'] for r in clean if r['driver']==d)
            for stop in range(case['min_pit_lap'],case['max_pit_lap']+1):
                for n in range(case['start'],case['horizon']+1):
                    anchor=local[p if n<=stop else p+1];row=dict(local[n])
                    if not finite(anchor.get('age')):raise ValueError('Observed stop tyre age is missing.')
                    row['compound']=anchor['compound'];row['age']=anchor['age']+(n-p if n<=stop else n-stop-1)
                    low,high=f['age_ranges'][row['compound']]
                    low,high=min(low,anchor['age']),max(high,anchor['age'])
                    if row['age']<0 or not low-2<=row['age']<=high+2 or abs(predict(f,row)-typical)>15:
                        raise ValueError('Candidate outside the fitted age/pace support.')
        except (ValueError,KeyError,TypeError):domain_ok=False
        c['eligible']=bool(c['fit_available'] and c['selection']['n']>=4 and c['test']['n']>=4
            and c['selection']['n']==baseline['selection']['n'] and c['test']['n']==baseline['test']['n']
            and c['selection']['mae']<=baseline['selection']['mae']*.95 and c['test']['mae']<=1.5 and domain_ok)
        c['candidate_domain_supported']=domain_ok
        c['diagnostics']={'training_rows':f['training_rows'],'alpha':f['alpha'],'tyre_age_support':f['age_ranges'],
            'coefficients_original_units':dict(zip(f['feature_names'],[b/s for b,s in zip(f['coefficients'],f['scales'])])),
            'coefficient_warning':'Regularized predictive associations, not causal effects.'} if f else None
        if c['eligible']:eligible.append(c['model'])
        c['reason']='At least 5% lower selection MAE with complete folds; final-test MAE within 1.5 s safety bound; candidate domain supported.' if c['eligible'] else 'Insufficient complete chronological folds, no 5% selection improvement, final-test MAE above 1.5 s, or unsupported candidate age/pace domain.'
    if len(eligible)>1:
        recommended=min((c for c in candidates[1:] if c['eligible']),key=lambda c:c['selection']['mae'])['model']
    baseline.update({'eligible':True,'reason':'Conservative fallback; original eligibility checks still apply.'})
    unavailable=[k for k in OPTIONAL if not fits.get('ridge_linear') or k not in fits['ridge_linear']['spec']['optional']]
    report={'version':MODEL_VERSION,'case_id':case_id,'profile':profile,'recommended':recommended,'eligible_models':eligible,
        'candidates':candidates,'clean_field_laps':len(clean),'missing_or_constant_features':unavailable,
        'selection_rule':'A more complex model needs at least 5% lower model-selection MAE. The separate final test can reject a model above the 1.5 s error limit; it isn’t used to tune parameters.',
        'validation_scope':'Models are checked against later laps from the same race. Accuracy on other races and the effects of alternative strategies haven’t been established.',
        'warnings':['The final fit uses later laps from the recorded race. This analysis isn’t a live race forecast.',
            'Race lap tracks progress through the race, rather than measured fuel load. Tyre and fuel effects aren’t separated.',
            'The previous lap’s timing gap estimates traffic, rather than physical distance between cars. It stays at its recorded value when the stop changes.',
            'Each lap uses the most recent weather reading within the previous 180 s. Missing optional inputs use medians from the training data.',
            'Tyre compounds are interpreted within the selected race. The same label can refer to different tyres in another season.']}
    fit_report={'case_id':case_id,'profile':profile,'families':list(FAMILIES),'clean_field_laps':len(clean),
        'fits':[{'model':name,'training_rows':f['training_rows'],'features':f['feature_names'],'alpha':f['alpha']} for name,f in fits.items() if f],
        'missing_or_constant_features':unavailable}
    return {'report':report,'fit_report':fit_report,'fits':fits,'rows':{(r['driver'],r['lap']):r for r in all_rows}}


def select_pace_model(case_id,feature_profile,model):
    report=backtest_pace_models(case_id,feature_profile)
    if type(model) is not str or model not in report['eligible_models']:
        raise ValueError('The specialist may only select a numerically eligible model.')
    chosen=next(c for c in report['candidates'] if c['model']==model)
    # Residual quantile is calibrated on selection blocks only; final-test coverage
    # is then measured independently. Small samples are explicitly visible.
    residuals=sorted(abs(r['error']) for r in chosen['selection_predictions'])
    q=residuals[min(len(residuals)-1,math.ceil((len(residuals)+1)*.9)-1)] if residuals else None
    tests=chosen['test_predictions']
    return {**report,'selected':model,'selection_mae':chosen['selection']['mae'],'test_mae':chosen['test']['mae'],
        'interval':{'level':.9,'half_width_seconds':q,'calibration_laps':len(residuals),'test_laps':len(tests),
            'test_coverage':sum(abs(r['error'])<=q for r in tests)/len(tests) if tests and q is not None else None,
            'warning':'Empirical lap-pace residual band; dependent, small samples. Not a counterfactual gap confidence interval.'}}


def predict_lap_pace(case_id,model,profile,lap,stop,degradation=1.,pace_shift=0.):
    from app.race_data import get_case
    case=get_case(case_id);bundle=_bundle(case_id,profile)
    fit=bundle['fits'].get(model)
    if fit is None:raise ValueError('No fitted contextual model available.')
    d=case['driver_info']['number'];p=case['pit']
    row=dict(bundle['rows'][(d,lap)])
    anchor=bundle['rows'][(d,p if lap<=stop else p+1)]
    if not finite(anchor.get('age')):raise ValueError('Observed tyre age is missing at the stop.')
    row['compound']=anchor['compound'];row['age']=anchor['age']+(lap-p if lap<=stop else lap-stop-1)
    if row['age']<0:raise ValueError('Intervention implies negative tyre age.')
    base={**row,'age':0.}
    return predict(fit,base)+degradation*(predict(fit,row)-predict(fit,base))+(pace_shift if lap>stop else 0.)
