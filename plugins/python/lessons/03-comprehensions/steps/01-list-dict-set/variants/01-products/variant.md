`products` is a list of dicts like `{"sku": "P-1", "name": "Desk", "price": 450, "stock": 0, "category": "office"}`. Write each with **one comprehension**:

1. `in_stock_names(products)`: the names of products with `stock` above 0, in order.
2. `price_by_sku(products)`: a dict of sku → price.
3. `categories(products)`: the **set** of categories.
4. `stock_labels(products)`: a list with `"sold out"` for a product with no stock and `"available"` for the others.
