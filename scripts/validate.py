import json
import subprocess
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from app.model import Objective, robustness, search, validation_report

subprocess.run([sys.executable,'-m','unittest','discover','-s','tests','-v'],cwd=ROOT,check=True)
report=validation_report()
report['reference_results']={}
for tool in ('search_pit_duration','search_pit_timing'):
    objective=Objective(tool=tool)
    result=search(objective)
    report['reference_results'][tool]={k:result[k] for k in ('baseline_gap','minimum_change','exact_duration_threshold','trace','curve')}
    report['reference_results'][tool]['robustness']=robustness(objective,result['selected_change'])
(ROOT/'docs'/'validation.json').write_text(json.dumps(report,indent=2)+'\n')
print('Wrote docs/validation.json')
