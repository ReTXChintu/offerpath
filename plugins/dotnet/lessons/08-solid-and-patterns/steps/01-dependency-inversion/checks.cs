using System.Reflection;
using Lab;
namespace LabChecks;

class FixedClock(DateOnly today) : IClock { public DateOnly Today => today; }

class RecordingSender : IEmailSender
{
    public List<(string To, string Subject, string Body)> Sent = new();
    public void Send(string to, string subject, string body) => Sent.Add((to, subject, body));
}

public class Checks
{
    static readonly DateOnly Today = new(2026, 3, 10);

    static (InvoiceService, RecordingSender) Make()
    {
        var sender = new RecordingSender();
        var ctor = typeof(InvoiceService).GetConstructor(new[] { typeof(IClock), typeof(IEmailSender) });
        Expect.True(ctor != null, "InvoiceService needs a constructor (IClock clock, IEmailSender email).");
        return ((InvoiceService)ctor!.Invoke(new object[] { new FixedClock(Today), sender }), sender);
    }

    static bool Remind(InvoiceService s, Invoice i)
    {
        try { return s.SendReminder(i); }
        catch (InvalidOperationException e) when (e.Message.Contains("SMTP"))
        {
            throw new CheckFailed("SendReminder still uses new SmtpEmailSender(). Send through the injected IEmailSender.");
        }
    }

    [Check("InvoiceService takes IClock and IEmailSender in its constructor")]
    public void Ctor() => Make();

    [Check("An overdue unpaid invoice sends one reminder with the right text")]
    public void Overdue()
    {
        var (service, sender) = Make();
        var result = Remind(service, new Invoice("INV-7", "client@example.com", Today.AddDays(-3), false));
        Expect.Equal(true, result, "SendReminder for an invoice 3 days overdue");
        Expect.Equal(1, sender.Sent.Count, "emails sent through the injected IEmailSender");
        Expect.Equal("client@example.com", sender.Sent[0].To, "the email's address");
        Expect.Equal("Payment reminder", sender.Sent[0].Subject, "the email's subject");
        Expect.Equal("Invoice INV-7 is 3 days overdue", sender.Sent[0].Body, "the email's body", "Count the days from the injected IClock, not DateTime.Now.");
    }

    [Check("No reminder when paid, due today or due later")]
    public void NotOverdue()
    {
        var (service, sender) = Make();
        Expect.Equal(false, Remind(service, new Invoice("A", "a@x.io", Today.AddDays(-10), true)), "SendReminder for a PAID overdue invoice");
        Expect.Equal(false, Remind(service, new Invoice("B", "b@x.io", Today, false)), "SendReminder for an invoice due TODAY");
        Expect.Equal(false, Remind(service, new Invoice("C", "c@x.io", Today.AddDays(5), false)), "SendReminder for an invoice due in 5 days");
        Expect.Equal(0, sender.Sent.Count, "emails sent");
    }
}
