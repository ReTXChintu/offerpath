var store = new InMemoryStore<Job>();
store.Add(new Job(2, "Backend Developer"));
store.Add(new Job(1, "React Developer"));
Console.WriteLine(string.Join(", ", store.All()));
Console.WriteLine(store.Find(1)?.Title ?? "not found");

public interface IEntity
{
    int Id { get; }
}

public record Job(int Id, string Title) : IEntity;

public class InMemoryStore<T> where T : class, IEntity
{
    private readonly Dictionary<int, T> _items = new();

    public int Count => 0; // TODO

    public void Add(T item)
    {
        // TODO: throw InvalidOperationException for a duplicate Id
        _items[item.Id] = item;
    }

    public T? Find(int id) => null; // TODO

    public IReadOnlyList<T> All() => _items.Values.ToList(); // TODO: sorted by Id

    public bool Remove(int id) => false; // TODO
}
