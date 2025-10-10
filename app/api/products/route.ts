import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabaseClient';

export async function GET(request: Request) {
  try {
    // Parse pagination params from URL (?page=2&limit=100)
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '100', 10); // default = 100

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    // Step 1: Fetch total count first (to detect out-of-range pages)
    const { count, error: countError } = await supabase
      .from('products')
      .select('*', { count: 'exact', head: true });

    if (countError) {
      console.error('Count fetch error:', countError);
      return NextResponse.json(
        { error: 'Failed to fetch product count' },
        { status: 500 }
      );
    }

    // Step 2: If requested page exceeds available products → return null
    if (count && from >= count) {
      return NextResponse.json({
        data: {
          total: count,
          current_page: page,
          per_page: limit,
          products: null
        }
      });
    }

    // Step 3: Fetch paginated products and their variants
    const { data: products, error } = await supabase
      .from('products')
      .select(`
        *,
        variants(*)
      `)
      .range(from, to);

    if (error) {
      console.error('Supabase error:', error);
      return NextResponse.json(
        { error: error.message || 'Failed to fetch products from database' },
        { status: 500 }
      );
    }

    // Step 4: If no products found for this page
    if (!products || products.length === 0) {
      return NextResponse.json({
        data: {
          total: count || 0,
          current_page: page,
          per_page: limit,
          products: null
        }
      });
    }

    // Step 5: Transform products into Shopify-like structured format
    const transformedProducts = products.map((product: any) => {
      const handle = (product.name || '')
        .toString()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '');

      const transformedVariants = (product.variants || []).map(
        (variant: any, vIndex: number) => {
          const rawId = variant?.id ?? variant?.variant_id ?? null;
          let numericId = Number(rawId);

          if (!Number.isFinite(numericId)) {
            const base =
              typeof product.id === 'number' && Number.isFinite(product.id)
                ? product.id * 1000
                : Math.floor(Date.now() / 1000) * 1000;
            numericId = base + (vIndex + 1);
          }

          return {
            id: numericId,
            title: variant?.quantity ?? '',
            price: (variant?.price ?? 0).toFixed(2),
            sku:
              variant?.sku ??
              `${handle.toUpperCase()}-${(variant?.quantity ?? '')
                .toString()
                .toUpperCase()}`,
            created_at: variant?.created_at ?? new Date().toISOString(),
            updated_at: variant?.updated_at ?? new Date().toISOString(),
            taxable: true,
            grams: 0,
            image: { src: product?.image ?? '' },
            weight: 0,
            weight_unit: 'kg'
          };
        }
      );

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

    // Step 6: Return structured JSON response
    return NextResponse.json({
      data: {
        total: count || transformedProducts.length,
        current_page: page,
        per_page: limit,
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
