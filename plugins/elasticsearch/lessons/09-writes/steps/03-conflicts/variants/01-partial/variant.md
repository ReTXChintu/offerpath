Two jobs write to the same product all the time: one sets the price, the other the stock. They read the product, change their field and save the whole document, so they undo each other's work.

Write `setPrice(client, sku, price)` and `setStock(client, sku, stock)` for the index `products`, so that they can run side by side. Neither reads the product first: each needs **one** request from your code. When a write of the server meets another one in the same moment, the **server** should try again, up to **5** times.

Both return `true`. For an unknown product they return `false` and create nothing.
