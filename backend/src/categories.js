// One list used by the whole app. The first five are the ones the demo data already uses.
// Mutable on purpose: the admin console edits the list and console.js refreshes this array in place.
export const DEFAULT_CATEGORIES = [
  'Sneakers', 'Fashion', 'Watches', 'Collectibles', 'Tech',
  'Trading Cards', 'Sports Cards', 'Jewellery', 'Electronics', 'Home & Garden', 'Beauty', 'Music', 'Video Games',
  'Toys & Hobbies', 'Books & Movies', 'Comics', 'Anime & Manga', 'Antiques & Vintage', 'Coins & Money',
  'Art & Handmade', 'Baby & Kids', 'Outdoors & Sports', 'Pets', 'Food & Drink', 'Cars & Bikes',
];
export const CATEGORIES = [...DEFAULT_CATEGORIES];
export const CONDITIONS = ['New', 'Like New', 'Used - Good', 'Used - Fair', 'Damaged', 'For parts'];
export const SUGGESTED_TAGS = ['Vintage', 'Graded', 'Sealed', 'Limited Edition', 'Near Mint', 'Rare', 'Handmade', 'Imported'];

// Colour words used by the photo AI and the Genie search filter.
export const COLORS = ['Black', 'White', 'Grey', 'Red', 'Blue', 'Green', 'Yellow', 'Orange', 'Pink', 'Purple', 'Brown', 'Beige', 'Gold', 'Silver', 'Multicolor'];
