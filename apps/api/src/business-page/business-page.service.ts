import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

/** What the owner writes for the public page. Stored in Business.settings.page. */
export interface PageContent {
  about: string;
  services: { name: string; price: string }[];
  refundPolicy: string;
  phone: string;
  email: string;
  address: string;
  published: boolean;
}

const MANAGERS = ['OWNER', 'ADMIN', 'MANAGER'];
const HIDDEN = ['REJECTED', 'SUSPENDED'];
const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/;
const LINK = /https?:|www\.|\b[a-z0-9-]+\.(com|in|net|org|online|co|io|me|link|xyz|site|shop)\b/i;

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * A public page for each business (/b/<slug>), for businesses without a website of their own.
 * Nothing is public until the owner publishes it, and only businesses with a verified bank account
 * (or our approval) can publish, because the page sits on CollectFlow's own domain.
 */
@Injectable()
export class BusinessPageService {
  constructor(private prisma: PrismaService) {}

  private content(b: any): PageContent {
    const p = (b.settings as any)?.page ?? {};
    return {
      about: p.about ?? '',
      services: Array.isArray(p.services) ? p.services : [],
      refundPolicy: p.refundPolicy ?? '',
      phone: p.phone ?? String(b.phone ?? '').replace(/\D/g, '').slice(-10),
      email: p.email ?? b.email ?? '',
      address: p.address ?? [b.address, b.city, b.state, b.pinCode].filter(Boolean).join(', '),
      published: p.published === true,
    };
  }

  /** Why this business can't publish yet, or null if it can. */
  private blocked(b: any): string | null {
    if (HIDDEN.includes(b.status)) return 'Your business is not active. Contact CollectFlow support.';
    if (b.status !== 'APPROVED' && !b.kyc?.bank?.verified) return 'Verify your bank account first. Then you can publish your page.';
    return null;
  }

  private async mine(businessId: string | undefined, userId: string) {
    if (!businessId) throw new ForbiddenException('No business on this account.');
    const b = await this.prisma.business.findUnique({ where: { id: businessId } });
    if (!b) throw new NotFoundException('Business not found.');
    if (b.ownerId !== userId) {
      const m = await this.prisma.businessMember.findFirst({ where: { businessId, userId, isActive: true } });
      if (!m || !MANAGERS.includes(m.role)) throw new ForbiddenException('Only the owner or an admin can change the business page.');
    }
    return b;
  }

  private ownerView(b: any) {
    return { slug: b.slug, name: b.name, category: b.category, blocked: this.blocked(b), page: this.content(b) };
  }

  async get(businessId: string | undefined, userId: string) {
    return this.ownerView(await this.mine(businessId, userId));
  }

  async save(businessId: string | undefined, userId: string, body: any) {
    const b = await this.mine(businessId, userId);
    const page: PageContent = {
      about: text(body?.about, 600),
      services: (Array.isArray(body?.services) ? body.services : [])
        .slice(0, 10)
        .map((s: any) => ({ name: text(s?.name, 80), price: text(s?.price, 40) }))
        .filter((s: { name: string }) => s.name),
      refundPolicy: text(body?.refundPolicy, 1000),
      phone: text(body?.phone, 20).replace(/\D/g, '').slice(-10),
      email: text(body?.email, 120).toLowerCase(),
      address: text(body?.address, 300),
      published: body?.published === true,
    };
    if ([page.about, page.refundPolicy, page.address, ...page.services.flatMap((s) => [s.name, s.price])].some((t) => LINK.test(t))) {
      throw new BadRequestException('Website links are not allowed in the page text.');
    }
    if (page.phone && !/^[6-9]\d{9}$/.test(page.phone)) throw new BadRequestException('Enter a valid 10-digit mobile number.');
    if (page.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(page.email)) throw new BadRequestException('Enter a valid email address.');
    if (page.published) {
      const why = this.blocked(b);
      if (why) throw new BadRequestException(why);
      const missing = [
        !page.about && 'about your business',
        !page.services.length && 'at least one service',
        !page.refundPolicy && 'refund and cancellation terms',
        !page.phone && 'a phone number',
        !page.email && 'an email address',
        !page.address && 'an address',
      ].filter(Boolean);
      if (missing.length) throw new BadRequestException(`Before publishing, add ${missing.join(', ')}.`);
    }
    // Names written fully in Marathi or Hindi used to give an empty slug, which can't be a link.
    const slug = SLUG.test(b.slug) ? b.slug : `business-${b.id.slice(-8).toLowerCase()}`;
    const saved = await this.prisma.business.update({
      where: { id: b.id },
      data: { slug, settings: { ...((b.settings as object) ?? {}), page } as any },
    });
    return this.ownerView(saved);
  }

  /** Only what the owner chose to publish. Never the sign-up phone, email or KYC details. */
  async view(slug: string) {
    const b = SLUG.test(slug) ? await this.prisma.business.findUnique({ where: { slug } }) : null;
    if (!b || this.blocked(b) || !this.content(b).published) throw new NotFoundException('This page is not available.');
    const { published, ...page } = this.content(b);
    return { slug: b.slug, name: b.name, category: b.category, city: b.city, approved: b.status === 'APPROVED', page };
  }
}
