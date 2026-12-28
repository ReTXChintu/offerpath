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

    public int Count => _items.Count;

    public void Add(T item)
    {
        if (!_items.TryAdd(item.Id, item))
            throw new InvalidOperationException($"An item with Id {item.Id} already exists");
    }

    public T? Find(int id) => _items.GetValueOrDefault(id);

    public IReadOnlyList<T> All() => _items.Values.OrderBy(x => x.Id).ToList();

    public bool Remove(int id) => _items.Remove(id);
}
