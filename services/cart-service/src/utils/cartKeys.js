// cart:guest:<id>, cart:user:<id>   -> hash, field = sku, value = JSON item
// saved:guest:<id>, saved:user:<id> -> hash cho "save for later"
// item: { productId, sku, qty, priceAtAdd, name, addedAt }
export const cartKey = (owner) => `cart:${owner.type}:${owner.id}`;
export const savedKey = (owner) => `saved:${owner.type}:${owner.id}`;
