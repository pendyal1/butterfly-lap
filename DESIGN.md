**User Story:**

Formula 1 is more complex than it looks. Most of the time winning or losing is just a matter of seconds. For example, 2023 Monza - if Leclerc’s pitstop had been 0.729 seconds shorter on Lap 20, he would have passed his teammate Carlos Sainz on lap 24. It’s almost like a butterfly effect. Most F1 fans have their own ‘what if..’ theories, supporting their beloved racers. Which is what ‘What if?’ aims to do, helping fans test their theories.

As a Formula 1 enthusiast, I want to test my theories about lap duration and lap timing in different scenarios, so that I can judge the outcome in a quantifiable, data driven way.

**Design:**

```mermaid
flowchart TD
    subgraph EXTERNAL["External sources - read only"]
        J["Jolpica: race calendar"]
        F["FastF1: historical race data"]
        O["OpenF1: fallback for 2023 onward"]
        A["F1Archive: fallback race data and recorded positions"]
    end

    subgraph BACKEND["Python backend - Cloud Run"]
        CAL["Calendar loader"]
        LOAD["Race-data loader and normalization"]
        REPLAY["Recorded replay loader"]
        ANALYSIS["Validation, analysis and exploration"]
        WORK["Working memory: numerical results and evidence"]
    end

    subgraph CACHE["Instance-local caches - no application database"]
        DISK["Ephemeral filesystem: normalized session JSON"]
        RAW["Temporary FastF1 raw-data cache"]
        MEM["Memory caches: sessions, pair contexts, plans, model fits and exploration"]
    end

    J -- "READ calendar" --> CAL
    F -- "READ first" --> LOAD
    O -- "READ if FastF1 fails and year is 2023 or later" --> LOAD
    A -- "READ fallback historical data" --> LOAD
    A -- "READ recorded car positions and running order" --> REPLAY

    RAW -- "READ during ingestion" --> LOAD
    LOAD -- "WRITE during ingestion; delete afterward" --> RAW
    DISK -- "READ valid cached session" --> LOAD
    LOAD -- "WRITE normalized session and provenance" --> DISK

    MEM -- "READ cached objects" --> ANALYSIS
    ANALYSIS -- "WRITE reusable objects" --> MEM
    LOAD --> ANALYSIS
    ANALYSIS -- "WRITE computed evidence" --> WORK
    WORK -- "READ for scenario checks and critique" --> ANALYSIS

    CAL -- "Calendar JSON" --> UI["Browser: selections, charts and recorded replay"]
    REPLAY -- "Recorded replay JSON" --> UI
    ANALYSIS -- "Stream analysis events and result JSON" --> UI
    UI -- "Requests and slider changes" --> ANALYSIS

    UI -- "WRITE received results and explored state" --> STATE["Browser memory"]
    STATE -- "READ when Download analysis is clicked" --> BLOB["Browser: JSON.stringify and Blob"]
    BLOB -- "WRITE download to user device" --> FILE["what-if-analysis.json"]
```

**Evaluation:**

The results of this application are theoretical cases that haven’t been practically performed. And, due to the nature of the theories, it can’t be backtested on historical data. This makes the evaluation of the output difficult.

As for the website itself, there are over 98 python tests and 60 browser tests to ensure full functionality. The browser also calls Gemini through Vertex AI to make sure it is working as intended.

**Token Cost:**

The website mainly has two use cases. Pit timing and duration. Pit timing makes 3 calls to the Gemini model along with 3 additional calls when it uses the pace models. Whereas, the pit duration question makes 3 calls to Gemini. For our example, we used 10,000 input tokens and 3,000 output tokens which cost $0.019 per investigation approximately.

**Metrics:**

As far as the time taken to run an experiment goes, it is composed of 2 parts. One part is the search, critic review, modeling, and scenario which approximately takes around 20 seconds on average. The second part is the question review done by Gemini which takes around 5 seconds on average. In total, we can expect around 25-30 seconds per theory test.

**Risks:**

People behind the pit walls tend to be really smart. They know when a rival undercuts and tend to plan actions accordingly. They also use the vast resources provided by AWS and Atlassian to run different predictive models. So essentially, even if we theorize that Leclerc could have crossed Sainz if the pit duration was 0.729 seconds shorter or a few laps earlier, it is possible that Sainz’s race engineer would have acted accordingly. At the end of the day, your theories are still theories, until proven otherwise!
