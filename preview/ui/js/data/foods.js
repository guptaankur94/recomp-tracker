/* Foods for one-tap logging: [id, name, unit, first amount, step, protein, kcal, fat, carbs, group, other names].
   unit 'g' = the numbers are per 100 g and the amount is in grams; any other unit = per one of it.
   Sources: USDA FoodData Central (SR), Indian Food Composition Tables 2017, Indian Nutrient Databank. Plain foods are
   good to about 10%; home-cooked dishes vary by 30–50%, mostly from the oil. A katori is taken as 150 g. */
const FOOD_ROWS = [
  ['egg-white', 'Egg white', 'egg white', 4, 1, 3.6, 17, 0.1, 0.2, 'Protein', 'anda safed'],
  ['egg', 'Whole egg, boiled', 'egg', 2, 1, 6.3, 78, 5.3, 0.6, 'Protein', 'anda yolk'],
  ['chicken', 'Chicken breast, cooked weight', 'g', 100, 50, 31, 165, 3.6, 0, 'Protein', 'murgh grilled'],
  ['chicken-raw', 'Chicken breast, raw weight', 'g', 100, 50, 22.5, 120, 2.6, 0, 'Protein', 'murgh uncooked'],
  ['chicken-curry', 'Chicken curry', 'katori', 1, 0.5, 17.7, 194, 11.4, 5.1, 'Protein', 'gravy masala'],
  ['whey', 'Whey protein', 'scoop', 1, 0.5, 25, 113, 0.5, 2, 'Protein', 'shake powder isolate'],
  ['fish', 'Fish, cooked', 'g', 100, 50, 26.2, 128, 2.7, 0, 'Protein', 'machli rohu tilapia'],
  ['paneer', 'Paneer', 'g', 50, 25, 18.9, 305, 24.8, 2.4, 'Protein', 'cottage cheese'],
  ['soya', 'Soya chunks, dry weight', 'g', 30, 10, 51.3, 327, 1.3, 34, 'Protein', 'nutri nuggets tvp'],
  ['tofu', 'Tofu, firm', 'g', 100, 50, 9, 78, 4.2, 2.9, 'Protein', 'soya paneer'],
  ['bar', 'Protein bar', 'bar', 1, 0.5, 20, 252, 9.6, 30.9, 'Protein', ''],
  ['hung-curd', 'Hung or Greek curd', 'g', 100, 50, 9, 97, 5, 4, 'Dairy', 'yogurt dahi'],
  ['curd', 'Plain curd', 'g', 200, 50, 3.5, 61, 3.3, 4.7, 'Dairy', 'yogurt dahi'],
  ['milk', 'Milk', 'glass, 250 ml', 1, 0.5, 8.1, 157, 8.4, 12.3, 'Dairy', 'doodh'],
  ['dal', 'Dal, home style', 'katori', 1, 0.5, 7.3, 137, 4.7, 15.8, 'Dal and beans', 'lentil'],
  ['rajma', 'Rajma', 'katori', 1, 0.5, 9, 216, 8.7, 24.6, 'Dal and beans', 'kidney beans'],
  ['chole', 'Chole', 'katori', 1, 0.5, 9.2, 245, 10.2, 30, 'Dal and beans', 'chana chickpeas'],
  ['sprouts', 'Moong sprouts', 'g', 100, 50, 7, 105, 0.4, 19.2, 'Dal and beans', ''],
  ['roti', 'Roti, no ghee', 'roti', 2, 1, 3.2, 96, 0.5, 19.3, 'Everyday', 'chapati phulka'],
  ['rice', 'Rice, cooked', 'katori', 1, 0.5, 4, 195, 0.4, 42.3, 'Everyday', 'chawal'],
  ['sabzi', 'Sabzi, mixed vegetables', 'katori', 1, 0.5, 3.7, 141, 9.6, 9.3, 'Everyday', 'vegetable bhaji'],
  ['oil', 'Oil or ghee', 'tsp', 1, 1, 0, 40, 4.5, 0, 'Everyday', 'butter'],
  ['idli', 'Idli', 'idli', 2, 1, 1.8, 55, 0.1, 11.3, 'Everyday', ''],
  ['dosa', 'Dosa, plain', 'dosa', 1, 1, 3.7, 138, 3, 23.1, 'Everyday', ''],
  ['poha', 'Poha', 'plate', 1, 0.5, 7.3, 271, 12.1, 32.3, 'Everyday', ''],
  ['banana', 'Banana', 'banana', 1, 1, 1.3, 105, 0.4, 27, 'Snacks', 'kela'],
  ['apple', 'Apple', 'apple', 1, 1, 0.5, 95, 0.3, 25.1, 'Snacks', 'seb'],
  ['almonds', 'Almonds', '10 almonds', 1, 0.5, 2.5, 69, 6, 2.6, 'Snacks', 'badam nuts'],
  ['peanuts', 'Peanuts', 'g', 30, 10, 25.8, 567, 49.2, 16.1, 'Snacks', 'moongphali nuts']
];

const FOODS = new Map(FOOD_ROWS.map(([id, name, unit, first, step, p, k, f, c, group, also]) => [id, { id, name, unit, first, step, p, k, f, c, group, also }]));
const FOOD_GROUPS = ['Protein', 'Dairy', 'Dal and beans', 'Everyday', 'Snacks'];
