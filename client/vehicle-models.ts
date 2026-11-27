export const modelsByMake: Record<string, string[]> = {
  Audi: ['A3', 'A4', 'A5', 'A6', 'Q2', 'Q3', 'Q5', 'Q7', 'e-tron'],
  BMW: ['1 Series', '2 Series', '3 Series', '4 Series', '5 Series', 'X1', 'X3', 'X5', 'i4', 'iX3'],
  BYD: ['Atto 3', 'Dolphin', 'Seal', 'Seal 6', 'Seal U'],
  Ford: ['Everest', 'Focus', 'Mustang', 'Ranger'],
  Honda: ['Accord', 'City', 'Civic', 'CR-V', 'Fit', 'Freed', 'HR-V', 'Jazz', 'Odyssey', 'Vezel'],
  Hyundai: ['Avante', 'Ioniq', 'Ioniq 5', 'Ioniq 6', 'Kona', 'Santa Fe', 'Tucson'],
  Kia: ['Carnival', 'Cerato', 'EV3', 'EV6', 'Niro', 'Seltos', 'Sorento', 'Sportage', 'Stonic'],
  Lexus: ['ES', 'IS', 'LBX', 'LM', 'NX', 'RX', 'UX'],
  Mazda: ['2', '3', '6', 'CX-3', 'CX-30', 'CX-5', 'CX-8', 'MX-5'],
  'Mercedes-Benz': ['A-Class', 'B-Class', 'C-Class', 'CLA', 'E-Class', 'EQA', 'GLA', 'GLB', 'GLC', 'S-Class'],
  MINI: ['Clubman', 'Cooper', 'Countryman'],
  Mitsubishi: ['Attrage', 'Eclipse Cross', 'Lancer', 'Outlander'],
  Nissan: ['Almera', 'Kicks', 'Leaf', 'Note', 'Qashqai', 'Serena', 'Sylphy', 'X-Trail'],
  Porsche: ['718', '911', 'Cayenne', 'Macan', 'Panamera', 'Taycan'],
  Subaru: ['Forester', 'Impreza', 'Levorg', 'Outback', 'WRX', 'XV'],
  Suzuki: ['Every', 'Jimny', 'Solio', 'Swift', 'Vitara'],
  Tesla: ['Model 3', 'Model S', 'Model X', 'Model Y'],
  Toyota: ['Alphard', 'Camry', 'Corolla', 'Corolla Altis', 'Corolla Cross', 'Harrier', 'Prius', 'RAV4', 'Sienta', 'Vios', 'Yaris Cross'],
  Volkswagen: ['Arteon', 'Golf', 'Passat', 'Polo', 'T-Cross', 'Tiguan', 'Touran'],
  Volvo: ['EX30', 'S60', 'V60', 'V90', 'XC40', 'XC60', 'XC90'],
};

export const makes = Object.keys(modelsByMake);
