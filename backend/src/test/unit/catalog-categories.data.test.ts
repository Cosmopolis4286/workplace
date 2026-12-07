import {
  USER_CATEGORIES,
  SERVICE_CATEGORIES,
  JOB_CATEGORIES,
} from '../../../prisma/data/catalog-categories.js';

// Regresión del bug de "Comida": una UserCategory con 'services'/'jobs' en
// allowedModules pero sin ninguna ServiceCategory/JobCategory sembrada deja
// al usuario con el módulo habilitado (PlanLimitsService, incluido el
// ensanchado por accountType FREELANCER/SERVICE_PROVIDER) pero el selector
// de categoría vacío. Este test falla si se repite ese hueco al agregar o
// modificar categorías en prisma/data/catalog-categories.js.
describe('catalog-categories.data — coherencia de seed', () => {
  const userCategoryNames = new Set(USER_CATEGORIES.map((c) => c.name));

  function categoriesWithModule(module: string): string[] {
    return USER_CATEGORIES.filter((c) => c.allowedModules.includes(module)).map(
      (c) => c.name
    );
  }

  function seededNames(entries: { userCategories: string[] }[]): Set<string> {
    return new Set(entries.flatMap((e) => e.userCategories));
  }

  it('cada UserCategory con módulo "services" tiene al menos una ServiceCategory que la referencia', () => {
    const withServices = categoriesWithModule('services');
    const seeded = seededNames(SERVICE_CATEGORIES);

    const missing = withServices.filter((name) => !seeded.has(name));

    expect(missing).toEqual([]);
  });

  it('cada UserCategory con módulo "jobs" tiene al menos una JobCategory que la referencia', () => {
    const withJobs = categoriesWithModule('jobs');
    const seeded = seededNames(JOB_CATEGORIES);

    const missing = withJobs.filter((name) => !seeded.has(name));

    expect(missing).toEqual([]);
  });

  it('SERVICE_CATEGORIES no referencia ninguna UserCategory inexistente (typo en el nombre)', () => {
    const invalidRefs = SERVICE_CATEGORIES.flatMap((sc) =>
      sc.userCategories
        .filter((name: string) => !userCategoryNames.has(name))
        .map((name: string) => `${sc.name} → ${name}`)
    );

    expect(invalidRefs).toEqual([]);
  });

  it('JOB_CATEGORIES no referencia ninguna UserCategory inexistente (typo en el nombre)', () => {
    const invalidRefs = JOB_CATEGORIES.flatMap((jc) =>
      jc.userCategories
        .filter((name: string) => !userCategoryNames.has(name))
        .map((name: string) => `${jc.name} → ${name}`)
    );

    expect(invalidRefs).toEqual([]);
  });

  // Los productos viven en /menu/* (@RequireModule('menu')): una categoría
  // que vende (inventory/orders) sin 'menu' no puede crear ni listar
  // productos — le pasaba a "Comercio" (tiendas, mayoristas, e-commerce).
  it('toda UserCategory que vende producto (inventory/orders) incluye "menu"', () => {
    const broken = USER_CATEGORIES.filter(
      (c) =>
        (c.allowedModules.includes('inventory') ||
          c.allowedModules.includes('orders')) &&
        !c.allowedModules.includes('menu')
    ).map((c) => c.name);

    expect(broken).toEqual([]);
  });

  it('toda subcategoría con techo propio que vende producto incluye "menu"', () => {
    const broken = USER_CATEGORIES.flatMap((c) =>
      c.subcategories
        .filter(
          (s: any) =>
            s.allowedModules?.length &&
            (s.allowedModules.includes('inventory') ||
              s.allowedModules.includes('orders')) &&
            !s.allowedModules.includes('menu')
        )
        .map((s: any) => `${c.name} > ${s.name}`)
    );

    expect(broken).toEqual([]);
  });

  it('no hay nombres de UserCategory duplicados', () => {
    const names = USER_CATEGORIES.map((c) => c.name);
    expect(names.length).toBe(new Set(names).size);
  });

  // Un oficio que vende repuestos necesita tienda e inventario: el techo propio
  // de la subcategoría es lo que dispara la creación de su Commerce.
  it('Máquinas de Coser vende producto (inventario y pedidos) aunque el rubro sea de servicios', () => {
    const rubro = USER_CATEGORIES.find(
      (c) => c.name === 'Reparación y Oficios Técnicos'
    );
    const sub = rubro?.subcategories.find(
      (s: { name: string }) => s.name === 'Máquinas de Coser'
    );
    expect(rubro?.allowedModules).not.toContain('inventory');
    expect(sub?.allowedModules).toEqual(
      expect.arrayContaining(['inventory', 'orders', 'menu', 'services'])
    );
  });
});
