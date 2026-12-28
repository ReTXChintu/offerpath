var inventory = new Inventory<Product>();
inventory.Add(new Product("P-2", "Chair"));
inventory.Add(new Product("P-1", "Desk"));
Console.WriteLine(string.Join(", ", inventory.All()));

public interface ISku
{
    string Sku { get; }
}

public record Product(string Sku, string Name) : ISku;

public class Inventory<T> where T : class, ISku
{
    private readonly Dictionary<string, T> _items = new();

    public int Count => _items.Count;

    public void Add(T item)
    {
        if (!_items.TryAdd(item.Sku, item))
            throw new InvalidOperationException($"{item.Sku} is already in the inventory");
    }

    public T? Find(string sku) => _items.GetValueOrDefault(sku);

    public IReadOnlyList<T> All() => _items.Values.OrderBy(x => x.Sku).ToList();

    public bool Remove(string sku) => _items.Remove(sku);
}
