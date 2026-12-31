The warehouse sends `item.returned` events: `{ messageId, sku, quantity }`. Write `onItemReturned({ db }, event)`:

- add `quantity` to `left` in the row of the table `stock` (`{ id: sku, left }`). The row always exists;
- the same event (same `messageId`) again changes nothing and doesn't throw, also when both copies arrive at the same moment;
- if the database fails in the middle, nothing is saved, and the error goes through.

Use the table `processed_messages` for the ids.
