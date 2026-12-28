using System.Reflection;
using Lab;
namespace LabChecks;

public class Checks
{
    static BankAccount Make(string owner, decimal? opening = null)
    {
        var ctor = typeof(BankAccount).GetConstructors().FirstOrDefault(c => c.GetParameters().Length == 2)
            ?? throw new CheckFailed("BankAccount needs a constructor (string owner, decimal openingBalance = 0).");
        try { return (BankAccount)ctor.Invoke(new object?[] { owner, opening ?? 0m }); }
        catch (TargetInvocationException e) when (e.InnerException != null) { throw e.InnerException; }
    }

    [Check("The constructor sets Owner and Balance, and rejects a negative opening balance")]
    public void Ctor()
    {
        var a = Make("Asha", 5000m);
        Expect.Equal("Asha", a.Owner, "Owner");
        Expect.Equal(5000m, a.Balance, "Balance after new BankAccount(\"Asha\", 5000)");
        var ctor = typeof(BankAccount).GetConstructors().First(c => c.GetParameters().Length == 2);
        Expect.True(ctor.GetParameters()[1].HasDefaultValue, "openingBalance needs a default value of 0, so new BankAccount(\"Ravi\") works.");
        Expect.Throws<ArgumentOutOfRangeException>(() => Make("X", -1m), "new BankAccount(\"X\", -1)");
    }

    [Check("Owner is read-only and Balance has a private setter")]
    public void Encapsulation()
    {
        var owner = typeof(BankAccount).GetProperty("Owner")!;
        Expect.True(owner.SetMethod == null || !owner.SetMethod.IsPublic, "Owner must not have a public setter. Give it only a getter.");
        var balance = typeof(BankAccount).GetProperty("Balance")!;
        Expect.True(balance.SetMethod != null && balance.SetMethod.IsPrivate, "Balance needs a private setter, so only the class changes it.");
    }

    [Check("Deposit and Withdraw change the balance and check the amount")]
    public void Money()
    {
        var a = Make("Asha", 1000m);
        a.Deposit(500m);
        Expect.Equal(1500m, a.Balance, "Balance after Deposit(500) on 1000");
        a.Withdraw(200m);
        Expect.Equal(1300m, a.Balance, "Balance after Withdraw(200)");
        Expect.Throws<ArgumentOutOfRangeException>(() => a.Deposit(0m), "Deposit(0)");
        Expect.Throws<ArgumentOutOfRangeException>(() => a.Withdraw(-5m), "Withdraw(-5)");
        var ex = Expect.Throws<InvalidOperationException>(() => a.Withdraw(5000m), "Withdraw(5000) with a balance of 1300");
        Expect.Equal("Insufficient funds", ex.Message, "the message");
        Expect.Equal(1300m, a.Balance, "Balance after a failed withdraw (must not change)");
    }

    [Check("IsPremium is true above 100000")]
    public void Premium()
    {
        Expect.Equal(false, Make("A", 100000m).IsPremium, "IsPremium with exactly 100000");
        Expect.Equal(true, Make("A", 100000.01m).IsPremium, "IsPremium with 100000.01");
    }
}
