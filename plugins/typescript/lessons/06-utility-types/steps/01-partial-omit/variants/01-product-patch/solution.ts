type Product = {
  sku: string;
  title: string;
  price: number;
  tags: string[];
};

type ProductPatch = Partial<Omit<Product, 'sku'>>;

function applyPatch(product: Product, patch: ProductPatch): Product {
  return { ...product, ...patch };
}
