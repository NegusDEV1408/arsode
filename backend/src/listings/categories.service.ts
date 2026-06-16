import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  children: CategoryNode[];
}

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Renvoie l'arborescence complète des catégories actives (pour l'écran catalogue). */
  async tree(): Promise<CategoryNode[]> {
    const all = await this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: { position: 'asc' },
      select: { id: true, name: true, slug: true, icon: true, parentId: true },
    });

    const byParent = new Map<string | null, typeof all>();
    for (const c of all) {
      const key = c.parentId;
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key)!.push(c);
    }

    const build = (parentId: string | null): CategoryNode[] =>
      (byParent.get(parentId) ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        icon: c.icon,
        children: build(c.id),
      }));

    return build(null);
  }
}
