var service = new InvoiceService(new SystemClock(), new ConsoleEmailSender());
var sent = service.SendReminder(new Invoice("INV-7", "client@example.com", DateOnly.FromDateTime(DateTime.Now).AddDays(-3), Paid: false));
Console.WriteLine($"Reminder sent: {sent}");

public record Invoice(string Number, string CustomerEmail, DateOnly DueDate, bool Paid);

public interface IClock
{
    DateOnly Today { get; }
}

public interface IEmailSender
{
    void Send(string to, string subject, string body);
}

public class SystemClock : IClock
{
    public DateOnly Today => DateOnly.FromDateTime(DateTime.Now);
}

public class ConsoleEmailSender : IEmailSender
{
    public void Send(string to, string subject, string body) => Console.WriteLine($"EMAIL to {to}: {subject} / {body}");
}

// Pretend this talks to a real mail server. You can't use it in a unit test.
public class SmtpEmailSender : IEmailSender
{
    public void Send(string to, string subject, string body) => throw new InvalidOperationException("No SMTP server in tests!");
}

public class InvoiceService(IClock clock, IEmailSender email)
{
    public bool SendReminder(Invoice invoice)
    {
        if (invoice.Paid || invoice.DueDate >= clock.Today) return false;
        var days = clock.Today.DayNumber - invoice.DueDate.DayNumber;
        email.Send(invoice.CustomerEmail, "Payment reminder", $"Invoice {invoice.Number} is {days} days overdue");
        return true;
    }
}
