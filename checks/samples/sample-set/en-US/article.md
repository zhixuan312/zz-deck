# Let an AI agent answer first-line support tickets first: a six-week pilot

This document is fictional. The company, its customers and every figure here are invented for a sample.

A customer who writes to Support waits 9 hours for a first reply, and 65% of tickets ask something we have already answered in writing. We propose that an AI agent replies first to three types of ticket, from our own help centre and order records, and hands the conversation to a person whenever the customer asks or the agent finds no answer. We ask for a six-week pilot from 11 January 2027: one engineer, two senior support staff at half time, and a pilot licence.

## 1. Today every ticket waits for a person

Support is 14 people. They answer email and chat from Monday to Friday, 9:00 to 18:00. Every ticket is read and answered by one of them, in the order it arrived.

A question with a one-line answer therefore waits in the same queue as a disputed refund. A ticket that arrives in the evening or at the weekend waits for the next working morning.

> [!NOTE]
> Out of scope: phone calls, and any change to the size of the team. In the pilot the agent decides no refund and changes no account.

## 2. What last quarter's tickets show

The figures are measurements from the support desk for July to September 2026.

### 2.1 A customer waits nine hours for a first reply

| Measure | Value | Kind |
|---|---|---|
| Tickets in the quarter | 24,000 | Measured |
| Time to the first reply | 9 hours | Measured, median of all tickets |
| Tickets that arrive outside office hours | 41% | Measured |
| Time to the first reply, for those tickets | 14 hours | Measured, median |
| Satisfaction after a ticket is closed | 3.9 of 5 | Measured, mean of 3,120 survey answers |

The first reply is the first message a person sends, not the automatic receipt. Half of all customers wait longer than 9 hours for it.

### 2.2 Most tickets ask what we have already answered

```figure dots
Of every 100 tickets, 65 are of three types whose answer is already written down: order status, account and sign-in, and product questions.
{"value": 65, "total": 100, "cols": 20}
```

| Type | Tickets | Share | Where the answer is |
|---|---|---|---|
| Order status | 8,160 | 34% | The order record |
| Returns and refunds | 5,520 | 23% | A person's decision |
| Account and sign-in | 3,840 | 16% | The help centre |
| Product questions | 3,600 | 15% | The help centre |
| Complaints | 2,880 | 12% | A person's judgement |

Order status, account and sign-in, and product questions are 15,600 of the 24,000 tickets, 65% (calculated). For these, the person who replies looks the answer up and writes it out again.

## 3. Three ways to shorten the wait

- **Hire four more people.** It is what we have done before. With 18 people the first reply would take about 6 hours (estimate). Hiring and training take three months, and a ticket that arrives at night or at the weekend still waits for the morning.
- **Build our own agent.** Our engineers would write it and own every part. We estimate three engineers for four months before it answers its first customer, and we do not yet know whether customers accept an agent's answer at all.
- **Buy an agent and connect it to our own answers.** A ready-made agent reads our help centre and our order records and replies in under 5 minutes at any hour (the target in section 6). One engineer can connect it within the pilot's six weeks.

We recommend the third, as a pilot. It answers the open question, whether customers accept such answers, in six weeks. Whether to build our own can be decided after that, with the pilot's numbers.

## 4. The proposal: the agent answers first, and a person is one step away

The agent replies first to three types of ticket. It writes only what it finds in our help centre or in the order record of the customer who wrote. When the customer asks for a person, or the agent finds no answer, the conversation goes to Support with everything said so far.

### 4.1 In a replay, the agent answered three ticket types well

In November 2026 we gave a trial copy of the agent 500 closed tickets from September, 100 of each type, and let it draft a reply to each. Two senior support staff read every draft. A draft counts as ready when both would have sent it unchanged.

| Type | Tickets in the quarter | Drafts ready, of 100 | In the pilot |
|---|---|---|---|
| Order status | 8,160 | 93 | Yes |
| Account and sign-in | 3,840 | 86 | Yes |
| Product questions | 3,600 | 76 | Yes |
| Returns and refunds | 5,520 | 41 | No, a person answers |
| Complaints | 2,880 | 12 | No, a person answers |

For the three types in the pilot, 255 of 300 drafts were ready, 85% (calculated). This is a test on closed tickets. It does not show how customers react to a live answer.

### 4.2 How one ticket is handled

1. **The customer writes.** By email or chat, at any hour.
2. **The agent looks for the answer.** It reads the help centre and that customer's own order record, and nothing else.
3. **It finds the answer.** It replies, says that it is an AI agent, and offers a person in the same message.
4. **It finds none, or the customer asks.** The conversation goes to a person with everything said so far, so the customer explains nothing twice.

### 4.3 What the agent may not do

- **No refund and no account change.** It explains the rule and hands the request to a person.
- **No other customer's data.** It can read only the record of the customer in the conversation.
- **No promise.** It gives no date, price or exception that is not in the help centre or the order record.

## 5. The pilot runs six weeks, in shadow mode first

| Step | Starts | What happens |
|---|---|---|
| Shadow mode | 11 January 2027 | The agent drafts a reply to every ticket of the three types and sends nothing. A person edits and sends |
| Order status | 25 January 2027 | The agent replies first to order status, 34% of tickets |
| Account and sign-in | 1 February 2027 | The agent replies first to account and sign-in, 16% of tickets |
| Product questions | 8 February 2027 | The agent replies first to product questions, 15% of tickets |
| Report and decision | 26 February 2027 | The measures in section 6, against their targets |

Shadow mode is the measurement, and its report is due on 22 January. A type goes live only if at least 75 of every 100 of its drafts were sent unchanged in shadow mode. A type that falls short stays in shadow mode, and its date moves. From 25 January to 19 February, a senior support person reads 1 answer in 10 that the agent sent, each working day.

```figure gantt
From 11 January 2027 the agent drafts for two weeks and sends nothing; it then replies first to order status from 25 January, to account and sign-in from 1 February and to product questions from 8 February, with the shadow report due on 22 January and the decision on 26 February.
{"cols":["11 Jan","18 Jan","25 Jan","1 Feb","8 Feb","15 Feb","22 Feb"],"rows":[["Shadow mode",0,2,"Drafts, sends nothing",1],["Order status",2,4,"34% of tickets"],["Account and sign-in",3,3,"16%"],["Product questions",4,2,"15%"],["Daily sample",2,4,"1 answer in 10"],["Report and decision",6,1,"26 Feb"]],"gates":[[1.57,"Shadow report"]]}
```

## 6. Four measures decide whether it worked

Each is measured over the pilot's last two weeks, 8 to 19 February 2027, for the three types.

| Measure | Baseline | Target |
|---|---|---|
| Time to the first reply, median | 9 hours | Under 5 minutes |
| Tickets resolved without a person | 0% | 70% or more |
| Wrong answers in the daily sample | Not applicable | Under 2% |
| Satisfaction after a ticket is closed, of 5 | 3.9 | 3.9 or more |

A ticket is resolved without a person when the customer neither asks for one nor writes again within three days. The rest, 30% or fewer, are handed to a person. The targets are a proposal. Only the baselines are measured, and they are last quarter's, for all tickets.

## 7. Three risks, each with a signal and an owner

- **The agent gives a wrong answer.** When the daily sample finds 2 or more wrong answers in 100 for a type, that type returns to shadow mode until the cause is fixed. The Support lead decides.
- **An answer shows another customer's data.** One case is enough. The agent is switched off within the hour, the customers concerned are told, and the Security lead decides when it may return.
- **A customer wants a person.** They ask once, in any words, and the conversation is handed over with everything said so far. In office hours the shift lead sees that a person replies within 15 minutes.

## 8. We ask for a six-week pilot

Approve a six-week pilot from 11 January 2027: one engineer for six weeks, two senior support staff at half time, and a pilot licence paid from the support tools budget.

- **By 22 January.** The shadow report: how many drafts were sent unchanged, by type.
- **From 25 January.** The agent replies first, one type a week.
- **On 26 February.** The four measures in section 6, and a decision: extend, change or stop.

Nobody's post is part of this decision. The time the pilot frees goes to returns, refunds and complaints.

## 9. Three things we do not know yet

- Whether customers accept a live answer from an agent as the two reviewers accepted its drafts. The replay cannot show it.
- How many customers ask for a person at once. Shadow mode cannot measure it; the first live week does.
- What the agent costs at full volume. The pilot licence has a fixed price, and the price after it has not been agreed.

## Sources

- Support desk, July to September 2026: 24,000 tickets with type, arrival time and time of first reply.
- Satisfaction survey, July to September 2026: 3,120 answers.
- Replay test, November 2026: 500 closed tickets from September 2026, drafts judged by two senior support staff.
