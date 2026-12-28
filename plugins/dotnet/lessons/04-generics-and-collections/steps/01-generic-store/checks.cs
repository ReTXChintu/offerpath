using Lab;
namespace LabChecks;

public record Thing(int Id, string Name) : IEntity;

public class Checks
{
    [Check("Add, Find and Count work")]
    public void Basics()
    {
        var s = new InMemoryStore<Thing>();
        s.Add(new Thing(5, "five"));
        s.Add(new Thing(2, "two"));
        Expect.Equal(2, s.Count, "Count after adding 2 items");
        Expect.Equal("two", s.Find(2)?.Name, "Find(2).Name");
        Expect.Equal<Thing?>(null, s.Find(99), "Find(99) for a missing id");
    }

    [Check("Remove says whether it removed something")]
    public void Remove()
    {
        var s = new InMemoryStore<Thing>();
        s.Add(new Thing(5, "five"));
        Expect.Equal(true, s.Remove(5), "Remove(5)");
        Expect.Equal(false, s.Remove(5), "Remove(5) a second time");
        Expect.Equal(0, s.Count, "Count after removing the only item");
    }

    [Check("Add throws InvalidOperationException for a duplicate Id")]
    public void Duplicate()
    {
        var s = new InMemoryStore<Thing>();
        s.Add(new Thing(1, "a"));
        Expect.Throws<InvalidOperationException>(() => s.Add(new Thing(1, "b")), "Add with an Id that is already there");
        Expect.Equal("a", s.Find(1)?.Name, "the first item stays", "Don't overwrite the item that was there.");
    }

    [Check("All() returns the items sorted by Id")]
    public void All()
    {
        var s = new InMemoryStore<Thing>();
        foreach (var id in new[] { 3, 1, 2 }) s.Add(new Thing(id, "x" + id));
        Expect.Seq(new[] { 1, 2, 3 }, s.All().Select(x => x.Id), "the ids from All()");
    }
}
