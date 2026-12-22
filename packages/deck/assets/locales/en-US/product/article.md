# Pilot dock booking at East Depot for two weeks

This example is fictional. Dockline, East Depot and every figure here are invented.

A truck that arrives at East Depot at 9 AM waits 42 minutes to unload, and one that arrives at 10 AM waits 16. Dockline lets a driver book a dock before leaving, so a driver who can come later does. We ask the operations lead for two weeks on one of the three docks, with a target of five minutes off the mean wait and no longer wait for trucks without a booking.

## The 9 AM queue

```figure columns
Mean wait from check-in to unloading by arrival hour: 8 AM 18 minutes, 9 AM 42, 10 AM 16 and 11 AM 12.
{"unit": " min", "items": [["8 AM", 18], ["9 AM", 42, 1], ["10 AM", 16], ["11 AM", 12]]}
```

The 9 AM arrivals wait 26 minutes longer than the 10 AM arrivals (calculated). The figures are means over four weeks of weekday mornings. They show where the queue forms. They do not show how many drivers could have come at ten.

## How a driver books

1. **Dispatch sets capacity.** The dispatcher on shift says how many trucks each hour can take.
2. **The driver picks an hour.** The screen shows which hours are full and how many places the others have left.
3. **The driver confirms.** A booking number arrives, and the dock is held for that hour.
4. **Plans change.** The driver picks a new hour and keeps the old place until the new one is confirmed.

The screen in the slides is a concept. Its hours and counts are examples.

## Walk-in trucks keep their place

One dock takes bookings. The other two serve trucks in the order they arrive, as all three do today.

> [!IMPORTANT]
> When booking is offline, the dispatcher on shift returns all three docks to the walk-in queue.

## What the pilot measures

| Measure | Baseline | Target after two weeks |
|---|---|---|
| Mean wait, all trucks | The prior four weeks, weekdays 8 AM to noon | 5 minutes lower |
| Mean wait, walk-in trucks | The same four weeks | No higher |

Both targets must be met before a wider pilot is discussed. A better overall mean can hide a longer walk-in queue.

## What we ask

Approve two weeks at East Depot, on weekdays from 8 AM to noon.

- **Before launch.** Dispatch works out the mean morning wait over the prior four weeks.
- **During the pilot.** Gate staff log the booking status, the check-in time and the unloading time of each truck.
- **After two weeks.** Operations checks both targets and decides whether to widen the pilot.

## What we do not know

- How many drivers are free to arrive an hour later.
- How much of the 26 minutes a booking recovers. The pilot is the measurement.
- Whether two weeks cover a month-end peak.

## Sources

- Gate log of East Depot, four weeks, weekdays 8 AM to noon: check-in and unloading times.
