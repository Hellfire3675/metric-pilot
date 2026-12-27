[![Metric Pilot · Sample monthly revenue and three-month projection](overview.svg)](https://hellfire3675.github.io/metric-pilot/)

# Metric Pilot · A tool-using data analysis agent

**[Run the agent](https://hellfire3675.github.io/metric-pilot/) · [Agent loop](agent.mjs) · [Tool implementations](tools.mjs) · [Train the classifier](train.py)**

Give Metric Pilot a CSV and an analysis goal. It inspects the schema, selects a tool with a trained classifier, binds columns, runs the calculation and checks the result. When the tool cannot run, the agent uses the observation to select a supported alternative. You can inspect the run log, browse the output rows and download a Markdown report.

## Try these tasks

| Goal | What to inspect |
| --- | --- |
| Forecast revenue for the next three months | Three competing methods and their rolling validation errors |
| Rank channels by total revenue | Which channel leads and how many rows contributed |
| Find unusual revenue spikes | A flagged record in the synthetic dataset |
| How are revenue and spend related? | A scatter plot and Pearson correlation |
| Check data quality | Missing cells, duplicate records and column completeness |

The initial preview runs the forecast tool directly. Press **Run agent** to classify the goal. **Tool & columns** lets you override the choice of analysis or fields. Use exact column names when possible.

### Make the agent change its plan

Choose **Import CSV**, paste the following data and select **Load data**.

```csv
Month,Region,Revenue
2025-01,North,120
2025-02,South,140
2025-03,North,180
```

Select **Forecast** and **Run agent**. Three months cannot support the validation window. The agent records that constraint and switches to monthly totals. The observed change is 60. It does not invent a future estimate.

## Architecture

```mermaid
flowchart LR
    A[CSV and goal] --> B[Profile schema]
    B --> C[MiniLM and ridge classifier]
    C --> D[Bind columns]
    D --> E[Run one local tool]
    E --> F{Usable result?}
    F -->|Missing prerequisite| G[Revise plan]
    G --> E
    F -->|Yes| H[Verify and export]
```

The [planner](agent.mjs) can visit at most four distinct analysis tools per run. Repeated actions are blocked. The [worker](agent.worker.mjs) performs local inference. No generated code, shell access or external business actions are available to the agent.

### Learned task selection

[train.py](train.py) embeds 60 labeled requests with a frozen MiniLM encoder. A centered multi-output ridge classifier learns six scores from 384 features using a dual solve with regularization 0.2. The [exported router](router.json) contains the learned weights and biases. A low score or small gap between leading classes routes to an audit. If the encoder fails to load, the log explicitly labels keyword-based selection.

The classifier selected the intended tool on **18 of 18** [held-out prompts](holdout.json), three per class. This small hand-written test measures intent selection only. It does not establish general accuracy on new domains or CSV schemas. The scores are regression outputs, not probabilities.

### Tools and checks

| Tool | Method |
| --- | --- |
| Quality audit | Column completeness, missing cells and exact repeated records |
| Group totals | Sums by nonempty categorical label |
| Trend | Observed monthly sums ordered by date |
| Forecast | Linear trend, last value and three-month mean. Select the smallest mean absolute error on the final three rolling one-step predictions, then project three months recursively |
| Outliers | Absolute modified z-score above 3.5 using the median absolute deviation |
| Correlation | Pearson r over complete pairs. Constant columns trigger a fallback |

The sample contains 96 synthetic sales records across four channels and 24 months. The three-month mean wins its validation comparison with a mean absolute error of 4,306.78. The next estimate is 70,434. These figures describe one simulated dataset. A small validation window may miss seasonality or a structural change.

## Run locally

Use Node.js 22+ and Python 3.12. No bundler or API key is needed.

```sh
git clone https://github.com/Hellfire3675/metric-pilot.git
cd metric-pilot
node --test agent.test.mjs
python -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://127.0.0.1:8000/). The 12 tests run without network access. They cover CSV parsing, routing, aggregation, fallback behavior, correlation, outliers, recursive forecasting and report escaping.

To regenerate the synthetic data, run `node sample.mjs`. To retrain the router, use a Python virtual environment and run the following from the project root.

```sh
python -m pip install -r requirements.txt
python train.py
node --test agent.test.mjs
```

The trainer verifies and caches the encoder weights, then rewrites [router.json](router.json) and [evaluation.json](evaluation.json). The latter includes the held-out vectors so JavaScript can verify predictions independently.

## Scope and data handling

- Use one supported analysis per goal. Arbitrary filters, joins, custom formulas and general conversation are outside this agent’s toolset. Check which fields the log reports. Unspecified columns default to the first compatible fields.
- Provide comma-separated text with unique headers and ISO dates, up to 2 MB, 10,000 records and 50 columns. Columns with at least 80% parseable nonempty values are classified as numeric or date fields. Missing or invalid inputs are skipped where required. Duplicates remain in the calculations.
- Data and goals stay in browser memory. Reports contain result values and your question. Refreshing resets the sample. Automatic routing downloads approximately 36 MB from Hugging Face and jsDelivr on first use. Manual tools skip that download.
- [MiniLM ONNX weights](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9) are downloaded separately. Browser inference uses [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html) and [Tokenizers.js](https://github.com/huggingface/tokenizers.js).
