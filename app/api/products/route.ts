import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabaseClient';

export async function GET() {
  try {
    // Fetch products with their variants
    const { data: products, error } = await supabase
      .from('products')
      .select(`
        *,
        variants(*)
      `);

    if (error) {
      console.error('Supabase error:', error);
      return NextResponse.json(
        { error: 'Failed to fetch products from database' },
        { status: 500 }
      );
    }

    if (!products || products.length === 0) {
      return NextResponse.json({
        data: {
          total: 0,
          products: []
        }
      });
    }

    // Optional debug to inspect raw payload (remove in production)
    // console.log('raw products:', JSON.stringify(products, null, 2));

    const transformedProducts = products.map((product: any) => {
      const handle = (product.name || '')
        .toString()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '');

      const transformedVariants = (product.variants || []).map((variant: any, vIndex: number) => {
        // Prefer explicit id fields. If missing or non-numeric produce a deterministic numeric fallback.
        const rawId = variant?.id ?? variant?.variant_id ?? null;
        let numericId = Number(rawId);

        if (!Number.isFinite(numericId)) {
          // Use product.id as base if numeric, else use timestamp as base.
          const base = typeof product.id === 'number' && Number.isFinite(product.id)
            ? product.id * 1000
            : Math.floor(Date.now() / 1000) * 1000;
          numericId = base + (vIndex + 1);
        }

        return {
          id: numericId,
          title: variant?.quantity ?? '',
          price: (variant?.price ?? 0).toFixed(2),
          sku: variant?.sku ?? `${handle.toUpperCase()}-${(variant?.quantity ?? '').toString().toUpperCase()}`,
          created_at: variant?.created_at ?? new Date().toISOString(),
          updated_at: variant?.updated_at ?? new Date().toISOString(),
          taxable: true,
          grams: 0,
          image: { src: product?.image ?? '' },
          weight: 0,
          weight_unit: 'kg'
        };
      });

      return {
        id: product.id,
        title: product.name ?? '',
        body_html: product.description ? `<p>${product.description}</p>` : '',
        vendor: '',
        product_type: product.category ?? '',
        created_at: product.created_at ?? new Date().toISOString(),
        handle,
        updated_at: product.updated_at ?? new Date().toISOString(),
        tags: '',
        status: product.in_stock ? 'active' : 'inactive',
        variants: transformedVariants,
        image: { src: product.image ?? '' }
      };
    });

    return NextResponse.json({
      data: {
        total: transformedProducts.length,
        products: transformedProducts
      }
    });

  } catch (err) {
    console.error('Error fetching products:', err);
    return NextResponse.json(
      { error: 'Failed to fetch products' },
      { status: 500 }
    );
  }
}
