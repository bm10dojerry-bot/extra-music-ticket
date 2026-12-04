# Initial Messenger reply wait

The queued inbound job's available_at must not be earlier than its customer's message time + 60 seconds while there is no earlier staff response in that chat. This applies to fresh inserts and requeued jobs; paid-ticket delivery is unchanged. The current claim function cancels superseded queued inbound jobs; current send guard honors manual/admin pause. Admin takeover must occur before staff sends. External Pancake/Meta staff echo ownership is not verified by this change and requires a separate integration test; do not assume its messages are captured.

Deployment order: verify the PR's Vercel Preview tests, apply and verify migration on the main database, merge and verify the new Production deployment. Do not test by sending real messages or creating real orders.
