**User Story:**

Formula 1 is more complex than it looks. Most of the time winning or losing is just a matter of seconds. For example, 2023 Monza - if Leclerc’s pitstop had been 0.729 seconds shorter on Lap 20, he would have passed his teammate Carlos Sainz on lap 24. It’s almost like a butterfly effect. Most F1 fans have their own ‘what if..’ theories, supporting their beloved racers. Which is what ‘What if?’ aims to do, helping fans test their theories.

As a Formula 1 enthusiast, I want to test my theories about lap duration and lap timing in different scenarios, so that I can judge the outcome in a quantifiable, data driven way.

**Design:**

![Project architecture: data sources, Cloud Run, instance caches and browser](docs/architecture.png)

![Agent workflow: planner, modeling specialist, Python tools and independent critic](docs/agent-workflow.png)

**Evaluation:**

The results of this application are theoretical cases that haven’t been practically performed. And, due to the nature of the theories, it can’t be backtested on historical data. This makes the evaluation of the output difficult.

As for the website itself, there are over 98 python tests and 60 browser tests to ensure full functionality. The browser also calls Gemini through Vertex AI to make sure it is working as intended.

**Token Cost:**

The website mainly has two use cases. Pit timing and duration. Pit timing makes 3 calls to the Gemini model along with 3 additional calls when it uses the pace models. Whereas, the pit duration question makes 3 calls to Gemini. For our example, we used 10,000 input tokens and 3,000 output tokens which cost $0.019 per investigation approximately.

**Metrics:**

As far as the time taken to run an experiment goes, it is composed of 2 parts. One part is the search, critic review, modeling, and scenario which approximately takes around 20 seconds on average. The second part is the question review done by Gemini which takes around 5 seconds on average. In total, we can expect around 25-30 seconds per theory test.

**Risks:**

People behind the pit walls tend to be really smart. They know when a rival undercuts and tend to plan actions accordingly. They also use the vast resources provided by AWS and Atlassian to run different predictive models. So essentially, even if we theorize that Leclerc could have crossed Sainz if the pit duration was 0.729 seconds shorter or a few laps earlier, it is possible that Sainz’s race engineer would have acted accordingly. At the end of the day, your theories are still theories, until proven otherwise!
