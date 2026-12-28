using Lab;
namespace LabChecks;

public record Part(string Sku, int Qty) : ISku;

public class Checks
{
    [Check("Add, Find, Count and Remove work")]
    public void Basics()
    {
        var s = new Inventory<Part>();
        s.Add(new Part("B", 1));
        s.Add(new Part("A", 2));
        Expect.Equal(2, s.Count, "Count after adding 2 items");
        Expect.Equal(2, s.Find("A")?.Qty, "Find(\"A\").Qty");
        Expect.Equal<Part?>(null, s.Find("Z"), "Find(\"Z\") for a missing sku");
        Expect.Equal(true, s.Remove("A"), "Remove(\"A\")");
        Expect.Equal(false, s.Remove("A"), "Remove(\"A\") again");
    }

    [Check("Add throws InvalidOperationException for a duplicate Sku")]
    public void Duplicate()
    {
        var s = new Inventory<Part>();
        s.Add(new Part("A", 1));
        Expect.Throws<InvalidOperationException>(() => s.Add(new Part("A", 9)), "Add with a Sku that is already there");
        Expect.Equal(1, s.Find("A")?.Qty, "the first item stays");
    }

    [Check("All() returns the items sorted by Sku")]
    public void All()
    {
        var s = new Inventory<Part>();
        foreach (var sku in new[] { "C", "A", "B" }) s.Add(new Part(sku, 1));
        Expect.Seq(new[] { "A", "B", "C" }, s.All().Select(x => x.Sku), "the skus from All()");
    }
}
