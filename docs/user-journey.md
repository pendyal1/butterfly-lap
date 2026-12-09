# A guided counterfactual experiment

The interaction follows The Receipts: a focused entry point, separate active work, then results with optional evidence views. The dark glass and moving team colors remain part of the visual material.

| Stage | Visible task | Gate to the next stage |
| --- | --- | --- |
| Race | Season and race; driver after ingestion; stop and eligible rival after driver selection. The interactive 3D track and cars open automatically after driver selection. | The chosen pair passes model prerequisites. |
| Question | Intervention, one question and relevant examples. | Successful interpretation, or explicit selection of the inspected preset. |
| Review | Interpretation, checkpoint, bounds and assumptions. | Explicit approval starts analysis. |
| Search | Tool events, completed candidate evaluations and status. | A complete result unlocks the result button; failure retains the recovery path. |
| Result | Minimum change, threshold slider and modeled crossing gap. Timing charts are optional. | The user chooses to challenge the result. |
| Challenge | One view at a time: assumptions, pace model, or source evidence. Export and return controls. | The user returns to explore or changes the question. |

The step trail permits revisiting available stages and marks the current stage. Hidden stages use the HTML hidden attribute, so their controls do not appear in the layout or keyboard tab order. Stage changes announce a new focused heading; no decorative animation is required when reduced motion is enabled.

Going back preserves selections and the explored intervention. Editing the question locks its earlier plan and result until a new plan is approved and searched. Changing the season, race, driver, stop or rival resets dependent stages and invalidates in-flight responses through the existing generation checks. During interpretation or search, navigation that could change the experiment is disabled.

The example-result shortcut opens the frozen Python benchmark directly in the result stage. It is explicitly an example, not a completed AI run. Search trace explains that distinction and never invents tool events. The backend may compute an eligibility preview during selection; it remains hidden during the normal race/question/review stages.

Desktop/mobile acceptance exercises these transitions using visible controls and the actual Python search, with a mocked planning transport. Error and delayed-response fixtures verify that incomplete work cannot expose a result.
