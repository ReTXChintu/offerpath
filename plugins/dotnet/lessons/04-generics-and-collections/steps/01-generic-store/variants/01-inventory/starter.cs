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

    public int Count => 0; // TODO

    public void Add(T item) => _items[item.Sku] = item; // TODO: duplicate Sku throws InvalidOperationException

    public T? Find(string sku) => null; // TODO

    public IReadOnlyList<T> All() => _items.Values.ToList(); // TODO: sorted by Sku

    public bool Remove(string sku) => false; // TODO
}
