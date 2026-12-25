# Lift truck telemetry: a proposal

Fictional. For the operations directors, January 2027.

A truck stands still for 38% of a shift in our two largest warehouses, and nobody knows why. We measured it for three weeks with a stopwatch and a clipboard.

## Where the time goes

| Reason | Share of idle time (%) |
|---|---|
| Waiting at a dock door | 41 |
| Waiting for a pick list | 27 |
| Charging | 19 |
| Not known | 13 |

## What a sensor would tell us

A sensor on each truck reports movement, lift height and battery level every 10 seconds. The dock doors already report when they open.

- **Doors.** Which door holds which truck, and for how long.
- **Lists.** When a list arrives after the truck does.
- **Batteries.** Which trucks charge at the busiest hour.

## Cost

64 trucks at EUR 210 each, EUR 13,440 once, and EUR 6 a truck a month.

## The decision

Fit 12 trucks in one warehouse for six weeks. Stop if idle time does not fall below 30%.
