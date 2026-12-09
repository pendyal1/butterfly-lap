## User story

Formula 1 is more complex than it looks. Teams compete on the track and behind the pit wall, where decisions about pit stops can affect their race. This led me to think: "What if the pit stop was a few laps earlier? What if the pit crew did a slightly better job? Would my favorite driver, Charles Leclerc, do better?"

Since Formula 1 can have way too many "what ifs," I chose to stick to pit-stop questions. The model tests the user's theory using different assumptions, and gives confidence in their theory.

## Design

To start of, the user selects particulars like race, driver, and the driver he wishes to pass. Then the backend checks the data availability. Later, the gemini model tool calls `inspect_available_data` before framing an objective to test. The user then reviews and approves this plan. Then pace modeling specialist runs, where a python model calculates the smallest change required to pass the intended driver and tests it under 400 different scenarios. These scenarios use diffrerent pace and timing assumptions. Moreover, a seperate gemini critic checks the results.  

```mermaid
flowchart TD
    A["Select race, pit stop and driver pair"] --> B["Backend loads data and checks eligibility"]
    B --> C{"Enough usable data?"}
    C -- "No" --> X["Explain why analysis is unavailable"]
    C -- "Yes" --> D["User enters a question"]
    D --> E["Gemini inspects data and structures the objective"]
    E --> F{"Supported question?"}
    F -- "No" --> X
    F -- "Yes" --> G["User reviews the plan and runs analysis"]
    G --> H{"Race-specific pit timing?"}
    H -- "Yes" --> I["Specialist fits, backtests and selects a pace model"]
    H -- "No" --> J["Python searches for the smallest change"]
    I --> J
    J --> K["Python tests different assumptions"]
    K --> L["Gemini critic reviews the computed evidence"]
    L --> M["User explores charts, sliders and downloads"]
```


### Reading and writing data

This website gets the F-1 calendar from Jolpica. Timing, tyres, and weather data from FastF1, OpenF1, and F1Archive using APIs. F1Archive also supplies the website with cars' positional data. Here, the backend stores the retrieved data as cache and stores the analysis in memory. Users can then view these results in the website and can download their experiments as JSON files; these experiments are not stored in a database. The app runs on Cloud Run and accesses Gemini models using Vertex AI.

### Scope and fallbacks

In the website the results assume that the driver we wish to cross won't respond to our strategies. This is often far from what happens in real-life. Teams are very observant to their rivals!
As a fallback to when gemini can't be reached, the website uses predefined logic to compare, using python for calculations. 

## Evaluation

The website passed 98 Python tests and 60 browser tests. These check the calculations, missing data, unsupported questions and website controls. The browser tests also use an AI response, while separate live checks used Gemini through Vertex AI. These make sure the website is working as intended. 

## Token cost

A Pit duration question normally uses three Gemini calls: two for inspecting the data and framing the objective, and one for the critic. Pit timing questions using race-specific pace models would require three additional calls from the modeling specialist.

Using an example of 10,000 input tokens and 3,000 output tokens across these calls, the estimated cost would be about $0.019 per run using Google's rates as for December 31, 2026. 

## Metrics

For a run, the gemini question review takes 5 seconds on average. Modeling, search and scenario tests along with critic takes 20 seconds on average. In total, average processing time is 25 seconds. 

## Risks

The results have the precision of three decimal places, but that doesn't guarantee the accuracy of three decimal places!
