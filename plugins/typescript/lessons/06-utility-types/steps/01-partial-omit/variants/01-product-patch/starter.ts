type Product = {
  sku: string;
  title: string;
  price: number;
  tags: string[];
};

type ProductPatch = Product;

function applyPatch(product: Product, patch: ProductPatch): Product {
  return Object.assign(product, patch);
}
