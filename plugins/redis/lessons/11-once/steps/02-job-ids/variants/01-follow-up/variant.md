A support ticket gets a follow-up mail some hours after the **last** message of the customer.

- `planFollowUp(queue, ticketId, hours)` plans the job `follow-up` with `{ ticketId }`, `hours` hours from now. If one is planned for this ticket already, it is **moved** to the new time: there is never more than one per ticket.
- After a follow-up was sent, the next message of the customer can plan a new one.

The function runs on several servers, so it can't remember anything itself.
