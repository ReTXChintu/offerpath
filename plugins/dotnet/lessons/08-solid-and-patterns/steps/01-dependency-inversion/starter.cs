var service = new InvoiceService();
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

// TODO: get IClock and IEmailSender through the constructor; no DateTime.Now, no new SmtpEmailSender()
public class InvoiceService
{
    public bool SendReminder(Invoice invoice)
    {
        var today = DateOnly.FromDateTime(DateTime.Now);
        if (invoice.Paid || invoice.DueDate >= today) return false;
        var days = today.DayNumber - invoice.DueDate.DayNumber;
        new SmtpEmailSender().Send(invoice.CustomerEmail, "Payment reminder", $"Invoice {invoice.Number} is {days} days overdue");
        return true;
    }
}
