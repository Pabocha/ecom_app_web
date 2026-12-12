import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatPrice, getProductPricing, getProductBadges, getPromoDiscount, getSoldPercentage, getCountdownParts, formatDate } from '@/utils/helpers.js';
import { buildDetailFromApi, getOptionsAtLevel, getHexForOption, getLeafVariant, updateLevelSelection } from '@/features/product/utils/helpers.js';
import ProductCard from '@/features/product/components/ProductCard.jsx';
import ProductSkeleton from '@/features/product/components/ProductSkeleton.jsx';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import { Building2, CheckCircle, Headphones, Heart, HelpCircle, Reply, RotateCcw, Share2, ShoppingCart, ShieldCheck, Truck, Zap, BadgeCheck } from 'lucide-react';
import TopBar from '@/components/shared/TopBar';
import RatingStars from '@/components/shared/RatingStars';
import { useProductDetailShop, useRecommendations } from '@/features/product/hooks/useProduct';
import { useFlashSaleByProduct } from '@/features/marketing/hooks/useMarketing';
import { useProductReviews } from '@/features/reviews/hooks/useProductReviews';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useFavoriteState, useToggleFavorite, useFavoriteCards } from '@/features/favorites/hooks/useFavorites';
import { useUIStore } from '@/stores/uiStore';
import BuyNowModal from '@/features/order/components/BuyNowModal';

const TABS = ["Description", "Caractéristiques", "Prix volume", "Avis", "Questions"];
const RATING_BG = ["bg-red-500", "bg-orange-400", "bg-yellow-400", "bg-lime-400", "bg-green-500"];

export default function ProductDetailPage({ product, onClose, onAddToCart, addingId, onOpenProduct, onOpenShop }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState(TABS[0]);
  const [selImg, setSelImg] = useState(null);
  const [selIndices, setSelIndices] = useState([0]);
  const [qty, setQty] = useState(1);
  const [qtyForProduct, setQtyForProduct] = useState(null);
  // La quantite de depart respecte la quantite minimale de commande du produit.
  if (product?.id && qtyForProduct !== product.id) {
    setQtyForProduct(product.id);
    setQty(Math.max(1, Number(product.min_order_quantity) || 1));
  }
  const [expanded, setExpanded] = useState(false);
  const [toast, setToast] = useState(null);
  const [buyNowItem, setBuyNowItem] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setSelImg(null);
  }, [product?.id]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const { data: flashSales = [], isPending } = useFlashSaleByProduct(product?.id);

  const { data: reviewsData = {}, isLoading: reviewsLoading } = useProductReviews(product?.id);
  const reviews = reviewsData.reviews || [];

  const reviewSummary = product?.review_summary || {};
  const reviewTotal = reviewSummary.total_reviews || product?.numbers_reviews || 0;
  const ratingsBreakdown = reviewSummary.ratings_breakdown || {};
  const ratingDistPct = [5, 4, 3, 2, 1].map((star) =>
    reviewTotal > 0 ? Math.round(((ratingsBreakdown[star] || 0) / reviewTotal) * 100) : 0
  );

  // MODIFICATION ICI — Favoris branché sur le backend
  const { user, isAuthenticated } = useAuth();
  const { data: favorited = false } = useFavoriteState(product?.id);
  const { mutate: toggleFavorite, isPending: favoriting } = useToggleFavorite();
  const { isFavorited, toggleFavorite: toggleFavoriteCard } = useFavoriteCards();

  const isOwnShop = isAuthenticated && user?.id && product?.seller_id
    ? Number(product.seller_id) === Number(user.id)
    : false;

  const handleContact = () => {
    if (!isAuthenticated) {
      useUIStore.getState().openLoginModal();
      return;
    }
    if (!product?.id || !product?.seller_id) return;
    navigate(`/messages?product=${product.id}&seller=${product.seller_id}`);
  };

  const handleQuote = () => {
    if (!isAuthenticated) {
      useUIStore.getState().openLoginModal();
      return;
    }
    if (!product?.id || !product?.seller_id) return;
    navigate(`/messages?product=${product.id}&seller=${product.seller_id}`);
  };

  const handleToggleFavorite = () => {
    if (!isAuthenticated) {
      useUIStore.getState().openLoginModal();
      return;
    }
    toggleFavorite(product?.id);
  };

  const { data: detailShopRes, isPending: detailShopLoading } = useProductDetailShop(product?.shop)

  const detailShop = detailShopRes?.data?.results || detailShopRes?.data || {};

  // MODIFICATION ICI — Recommandations dynamiques (context: product_detail)
  const { data: recomRes, isLoading: recomLoading } = useRecommendations(
    { context: 'product_detail', seed_product_id: product?.id },
    { enabled: !!product?.id },
  );
  const recommendedProducts = (recomRes?.data?.items || recomRes?.data || [])
    .map(item => item.product || item);

  // MODIFICATION ICI — Arbre de variantes dynamique (N niveaux)
  const variantDepth = product?.variant_tree?.structure?.length || 0;
  useEffect(() => {
    if (selIndices.length !== variantDepth) {
      setSelIndices(Array(variantDepth).fill(0));
    }
  }, [variantDepth]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!product) {
    return (
      <div className="min-h-screen bg-gray-100">
        <TopBar onBack={onClose} />
        <ProductSkeleton />
      </div>
    );
  }

  // Données construites depuis l'API via les helpers
  const pricing = getProductPricing(product);
  const badges = getProductBadges(product);
  const discountPct = getPromoDiscount(product.pricing_display);
  const detail = buildDetailFromApi(product);

  const flashSale = flashSales[0] || null;
  const isFlash = !!flashSale;
  const promoEndAt = product?.pricing_display?.promo_details?.end_at || flashSale?.end_at || null;
  const countdown = getCountdownParts(promoEndAt, now);
  const soldPct = getSoldPercentage(product);

  // Variante choisie : son stock et son prix specifique priment sur ceux du produit.
  const hasVariants = !!detail.variantData;
  const selectedLeaf = hasVariants ? getLeafVariant(detail.variantData, selIndices) : null;
  const availableStock = hasVariants ? Number(selectedLeaf?.stock_quantity ?? 0) : Number(detail.stock ?? 0);
  const moq = Math.max(1, Number(product.min_order_quantity) || 1);
  const canBuy = availableStock >= moq && (!hasVariants || !!selectedLeaf);
  const shownPricing = pricing.type !== 'promo' && selectedLeaf?.price_override != null
    ? { ...pricing, mainPrice: formatPrice(selectedLeaf.price_override), oldPrice: null }
    : pricing;
  const safeQty = Math.min(Math.max(qty, moq), Math.max(availableStock, moq));

  const handleLevelClick = (level, idx) => {
    setSelIndices(updateLevelSelection(selIndices, level, idx));
  };

  const mainImage = selImg !== null 
  ? product?.galerie_images?.[selImg]?.image 
  : (product?.image);

  const getSelectedVariants = () => {
    const selectedVariants = {};
    detail.variantData?.attrInfo?.forEach((attr, i) => {
      selectedVariants[attr.code] = getOptionsAtLevel(detail.variantData, selIndices, i)?.[selIndices[i]]?.value;
    });
    return selectedVariants;
  };

  const addSelectionToCart = (onDone) => {
    if (!canBuy) return;
    const selectedVariants = getSelectedVariants();
    onAddToCart(
      {
        ...product,
        qty: safeQty,
        selectedVariants,
        // Sans variant_id, le backend recevait le produit parent et refusait l'ajout
        // (« Ce produit a des variantes ») alors que l'ecran affichait « ajouté au panier ».
        ...(selectedLeaf ? { variant_id: selectedLeaf.id } : {}),
        cartKey: `${product.id}-${selectedLeaf?.id || 'simple'}`,
      },
      {
        onSuccess: () => {
          setToast('Produit ajouté au panier');
          onDone?.();
        },
        onError: (error) => {
          const data = error?.response?.data;
          const msg = data?.detail || data?.error || (Array.isArray(data?.non_field_errors) ? data.non_field_errors[0] : null)
            || (Array.isArray(data) ? data[0] : null) || "Impossible d'ajouter ce produit au panier.";
          setToast(msg);
        },
      },
    );
  };

  const afterAdd = () => addSelectionToCart();

  // Achat direct : commande et paiement dans une modale, sans passer par le panier.
  const handleBuyNow = () => {
    if (!canBuy) return;
    if (!isAuthenticated) {
      useUIStore.getState().openLoginModal();
      return;
    }
    const labels = detail.variantData?.attrInfo || [];
    const selected = getSelectedVariants();
    const variantLabel = labels.map((a) => `${a.name}: ${selected[a.code] ?? '—'}`).join(' · ');
    setBuyNowItem({
      productId: product.id,
      variantId: selectedLeaf?.id || null,
      name: product.name,
      image: product.image,
      variantLabel: hasVariants ? variantLabel : '',
      qty: safeQty,
    });
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <TopBar onBack={onClose} />

      <div className="max-w-[1300px] mx-auto px-4 py-5 grid grid-cols-[580px_1fr] gap-6">
        {/* LEFT: Images */}
        <div>
          <div className="bg-white rounded-lg shadow-sm overflow-hidden mb-3">
            <div className="relative" style={{ paddingTop: '66%' }}>
              <img 
                src={mainImage} 
                alt={product.name} 
                className="absolute inset-0 w-full h-full object-cover transition-all duration-300" 
              />
              {/* MODIFICATION ICI — badges depuis l'API */}
              {badges.map((b, i) => {
                const styleMap = { sale: 'bg-red-500', hot: 'bg-orange-500', b2b: 'bg-blue-600', new: 'bg-green-600' };
                const labelMap = { sale: 'Promo', hot: 'Populaire', b2b: 'B2B', new: 'Nouveau' };
                return <span key={b.key} className={`absolute left-3 ${i > 0 ? 'top-10' : 'top-3'} ${styleMap[b.key] || 'bg-blue-600'} text-white text-[12px] font-black px-2.5 py-1 rounded-sm`}>{b.label || labelMap[b.key] || 'Nouveau'}</span>;
              })}
            </div>
          </div>

          <div className="grid grid-cols-5 gap-2.5 mb-5">
            {/* 1. BOUTON MINIATURE POUR L'IMAGE PRINCIPALE */}
            {(product?.image) && (
              <button 
                onClick={() => setSelImg(null)}
                className={`rounded-lg overflow-hidden border-2 transition-all ${selImg === null ? 'border-orange-500 opacity-100' : 'border-transparent opacity-60 hover:opacity-100'}`}
              >
                <img src={product?.image} alt="Principale" className="w-full h-20 object-cover" />
              </button>
            )}

            {/* 2. LES IMAGES SECONDAIRES DE LA GALERIE */}
            {Array.isArray(product?.galerie_images) && product.galerie_images.slice(0, 4).map((img, i) => (
              <button 
                key={i} 
                onClick={() => setSelImg(i)}
                className={`rounded-lg overflow-hidden border-2 transition-all ${selImg === i ? 'border-orange-500 opacity-100' : 'border-transparent opacity-60 hover:opacity-100'}`}
              >
                <img src={img.image} alt="" className="w-full h-20 object-cover" />
              </button>
            ))}
          </div>

          {/* Tabs */}
          <div className="bg-white rounded-lg shadow-sm p-5">
            <div className="flex gap-0 border-b border-gray-100 mb-5">
              {TABS.map(t => (
                <button key={t} onClick={() => setTab(t)} className={`pb-3 px-5 text-[13px] font-black transition-all border-b-2 ${tab === t ? 'border-orange-500 text-orange-500' : 'border-transparent text-gray-400 hover:text-gray-800'}`}>
                  {t}
                </button>
              ))}
            </div>

            {tab === 'Description' && (
              <div className="text-[14px] text-gray-600 leading-relaxed">
                <p className="mb-4">{detail.description}</p>
                {detail.features.length > 0 && (
                  <div className="mb-4">
                    <div className="text-[13px] font-bold text-gray-700 mb-2">Points forts</div>
                    <ul className="space-y-1.5">
                      {detail.features.map((line, i) => <li key={i} className="flex items-start gap-2"><CheckCircle size={16} className="mt-0.5 shrink-0 text-orange-500" />{line}</li>)}
                    </ul>
                  </div>
                )}
                <ul className="space-y-1.5">
                  {detail.descLines.map((line, i) => <li key={i} className="flex items-start gap-2"><CheckCircle size={16} className="mt-0.5 shrink-0 text-green-500" />{line}</li>)}
                </ul>
              </div>
            )}

            {tab === 'Caractéristiques' && (
              <table className="w-full text-[13px]">
                <tbody>{detail.specs.map(([label, value]) => <tr key={label} className="border-b border-gray-50"><td className="py-2.5 font-bold text-gray-500 w-44">{label}</td><td className="py-2.5 text-gray-800">{value}</td></tr>)}</tbody>
              </table>
            )}

            {tab === 'Prix volume' && (
              <div className="overflow-hidden rounded-lg border border-gray-100">
                <table className="w-full text-[13px]">
                  <thead><tr className="bg-[#0d1b2a] text-white"><th className="py-3 px-4 text-left font-bold">Quantité</th><th className="py-3 px-4 text-left font-bold">Prix unitaire</th><th className="py-3 px-4 text-left font-bold">Économisez</th></tr></thead>
                  <tbody>{detail.volumePricing.map((vp, i) => <tr key={vp.qty} className={`border-t border-gray-50 ${vp.best ? 'bg-green-50 font-bold' : ''}`}><td className="py-3 px-4">{vp.qty}</td><td className={`py-3 px-4 font-['Barlow_Condensed'] font-black ${vp.best ? 'text-green-600 text-[17px]' : ''}`}>{formatPrice(vp.price)}</td><td className="py-3 px-4 font-black text-green-600">{vp.label}</td></tr>)}</tbody>
                </table>
              </div>
            )}

            {tab === 'Avis' && (
              <div className="space-y-4">
                <div className="flex items-center gap-6 pb-4 border-b border-gray-100">
                  <div className="text-center"><div className="font-['Barlow_Condensed'] text-[48px] font-black text-[#0d1b2a]">{product.average_rating?.toFixed(1) || '0.0'}</div><RatingStars rating={product.average_rating || 0} /><div className="text-[12px] text-gray-400">{(product.numbers_reviews || 0).toLocaleString()} avis</div></div>
                  <div className="flex-1 space-y-1.5">{ratingDistPct.map((pct, i) => <div key={i} className="flex items-center gap-2 text-[12px]"><span className="w-8 text-right text-gray-500">{5 - i}★</span><div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden"><div className={`h-full ${RATING_BG[i]} rounded-full transition-all`} style={{ width: `${pct}%` }} /></div><span className="w-6 text-right text-gray-400">{pct}%</span></div>)}</div>
                </div>
                {reviewsLoading ? (
                  <p className="text-[13px] text-gray-400 text-center py-8">Chargement des avis...</p>
                ) : reviews.length > 0 ? (
                  reviews.map((r, i) => <div key={r.id} className={`pb-4 ${i < reviews.length - 1 ? 'border-b border-gray-50' : ''}`}><div className="flex items-center gap-2 mb-1"><RatingStars rating={r.rating} /><span className="text-[13px] font-bold text-[#0d1b2a]">{r.user?.first_name} {r.user?.last_name}</span>{r.is_edited && <span className="text-[10px] bg-gray-100 text-gray-500 font-black px-1.5 py-0.5 rounded">Modifié</span>}<span className="ml-auto text-[11px] text-gray-400">{r.date_added ? formatDate(r.date_added) : ''}</span></div>{r.comment && <p className="text-[13px] text-gray-600 leading-relaxed">{r.comment}</p>}<div className="mt-2 flex items-center gap-3 text-[11px] text-gray-400"><button className="hover:text-orange-500 font-bold">Signaler</button></div></div>)
                ) : (
                  <p className="text-[13px] text-gray-400 text-center py-8">Aucun avis pour le moment. Soyez le premier à donner votre avis.</p>
                )}
              </div>
            )}

            {tab === 'Questions' && <div className="space-y-4">{detail.questions.map((q, i) => <div key={i} className="pb-4 border-b border-gray-50 last:border-0"><div className="text-[14px] font-bold text-[#0d1b2a] flex items-start gap-2"><HelpCircle size={16} className="mt-0.5 shrink-0 text-orange-500" />{q.q}</div><div className="mt-2 text-[13px] text-gray-600 flex items-start gap-2 pl-6"><Reply size={14} className="mt-0.5 shrink-0 text-gray-300" />{q.a}</div></div>)}</div>}
          </div>

        </div>

        {/* RIGHT: Product Info */}
        <div className="space-y-4">
          <div className="bg-white rounded-lg shadow-sm p-5">
            <div className="flex items-start justify-between mb-2">
              <div className="flex-1">
                {/* MODIFICATION ICI — badges depuis l'API */}
                {badges.length > 0 && <div className="flex gap-1.5 mb-2.5">{badges.map(b => {
                  const labelMap = { sale: 'Promo', hot: 'Populaire', b2b: 'B2B', new: 'Nouveau' };
                  return <span key={b.key} className="rounded text-[10px] font-black px-2 py-0.5 uppercase tracking-wider bg-orange-100 text-orange-600">{b.label || labelMap[b.key] || b.key}</span>;
                })}</div>}
                <h1 className="text-[20px] font-black text-[#0d1b2a] leading-tight">{product.name}</h1>
              </div>
              <button onClick={handleToggleFavorite} disabled={favoriting} className="p-2 rounded-full hover:bg-gray-100 transition-colors shrink-0">
                <Heart size={20} className={favorited ? 'text-red-500 fill-red-500' : 'text-gray-400'} />
              </button>
            </div>
            <div className="flex items-center gap-2 mb-2"><RatingStars rating={product.average_rating} /><span className="text-[12px] text-gray-500">{(product.average_rating || 0).toFixed(1)} ({(product.numbers_reviews || 0).toLocaleString()} avis)</span></div>
            <div className="flex items-center gap-2 text-[12px] text-gray-400 mb-3"><Building2 size={13} /> Vendu par <span className="font-bold text-[#0d1b2a]">{product.shop_name}</span>{product.shop_is_verified && <span className="text-green-600 flex items-center gap-0.5"><BadgeCheck size={12} /> Vérifié</span>}</div>

            {/* Price */}
            {/* MODIFICATION ICI — prix depuis pricing_display de l'API */}
            <div className="flex items-end gap-3 mb-4"><div className="font-['Barlow_Condensed'] text-[38px] font-black text-orange-500 leading-none">{shownPricing.mainPrice}</div>{shownPricing.oldPrice && <div className="text-[16px] text-gray-400 line-through mb-1">{shownPricing.oldPrice}</div>}{discountPct && <span className="rounded bg-red-100 px-2 py-1 text-[12px] font-black text-red-600 mb-1">{discountPct}</span>}</div>

            {/* Volume Pricing — MODIFICATION ICI : tous les paliers affichés directement */}
            {detail.volumePricing?.length > 0 && (
              <div className="mb-4 overflow-hidden rounded-lg border border-gray-200">
                <table className="w-full text-[12px]">
                  <thead><tr className="bg-[#0d1b2a] text-white"><th className="py-2 px-3 text-left font-bold">Qté</th><th className="py-2 px-3 text-left font-bold">Prix u.</th><th className="py-2 px-3 text-left font-bold">Remise</th></tr></thead>
                  <tbody>{detail.volumePricing.map((vp, i) => <tr key={vp.qty} className={`border-t border-gray-100 ${vp.best ? 'bg-green-50 font-bold' : ''}`}><td className="py-1.5 px-3 text-gray-600">{vp.qty}</td><td className={`py-1.5 px-3 font-['Barlow_Condensed'] font-black ${vp.best ? 'text-green-600' : 'text-[#0d1b2a]'}`}>{formatPrice(vp.price)}</td><td className="py-1.5 px-3 font-black text-green-600">{vp.label}</td></tr>)}</tbody>
                </table>
              </div>
            )}

            {/* Sélecteurs de variantes dynamique (N niveaux) */}
            {detail.variantData?.attrInfo?.map((attr, level) => {
              const options = getOptionsAtLevel(detail.variantData, selIndices, level);
              const sel = selIndices[level];
              if (!options?.length) return null;
              return (
                <div key={attr.code} className="mb-4">
                  <div className="text-[13px] font-bold text-gray-500 mb-2">
                    {attr.name} : <span className="text-[#0d1b2a]">{options[sel]?.value}</span>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {options.map((opt, i) => {
                      if (attr.hasHex) {
                        return (
                          <button
                            key={opt.value}
                            onClick={() => handleLevelClick(level, i)}
                            className={`w-9 h-9 rounded-full border-2 transition-all ${i === sel ? 'border-orange-500 scale-110' : 'border-gray-200'}`}
                            style={{ backgroundColor: getHexForOption(detail.variantData, selIndices, level, i) }}
                          />
                        );
                      }
                      return (
                        <button
                          key={opt.value}
                          onClick={() => handleLevelClick(level, i)}
                          className={`px-4 py-2 rounded border text-[13px] font-bold transition-all ${i === sel ? 'border-orange-500 bg-orange-50 text-orange-500' : 'border-gray-200 text-gray-600 hover:border-orange-300'}`}
                        >
                          {opt.value}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Vente Flash */}
            {isPending ? (
              <div className="mb-4 rounded-xl bg-gray-100 p-3">
                <div className="h-6 w-40 animate-pulse rounded bg-gray-300" />
                <div className="mt-2 h-4 w-52 animate-pulse rounded bg-gray-200" />
                <div className="mt-2 h-2 rounded-full bg-gray-200" />
              </div>
            ) : isFlash ? (
              <div className="mb-4 overflow-hidden rounded-xl border border-gray-200 shadow-sm">
                <div className="flex items-center gap-2 bg-red-500 px-3 py-2.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-red-500"><Zap size={14} /></span>
                  <div>
                    <div className="text-[13px] font-black text-white uppercase tracking-wide leading-none">Vente Flash</div>
                    {flashSale?.name && <div className="text-[11px] font-bold text-red-100 leading-tight">{flashSale.name}</div>}
                  </div>
                </div>
                <div className="bg-white px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-bold text-gray-600">Promo se termine dans</span>
                    <span className="font-['Barlow_Condensed'] text-[16px] font-black text-red-600">{countdown.text}</span>
                  </div>
                  <div className="mt-2">
                    <div className="flex justify-between text-[11px] font-bold text-gray-600">
                      <span>Déjà vendu</span>
                      <span>{soldPct}%</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-gray-200 overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-orange-400 to-red-500 rounded-full" style={{ width: `${soldPct}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Stock */
              <div className="mb-4"><div className="flex justify-between text-[12px] mb-1"><span className="text-gray-500">Disponibilité</span><span className={`font-bold ${canBuy ? 'text-green-600' : 'text-red-500'}`}>{availableStock > 0 ? `${availableStock} en stock` : 'Épuisé'}</span></div>{availableStock > 0 && <div className="h-2 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-gradient-to-r from-green-400 to-green-500 rounded-full" style={{ width: `${Math.min((availableStock / 100) * 100, 100)}%` }} /></div>}{moq > 1 && <div className="text-[11px] text-gray-500 mt-1">Commande minimale : {moq} unités{availableStock > 0 && availableStock < moq ? ' — stock insuffisant pour cette variante' : ''}</div>}</div>
            )}

            {/* Qty + Add to Cart + Buy Now */}
            <div className="flex items-center gap-3 mb-3">
              <div className="flex items-center border border-gray-200 rounded">
                <button onClick={() => setQty(Math.max(moq, safeQty - 1))} disabled={safeQty <= moq} className="px-3 py-2.5 text-gray-500 hover:text-orange-500 font-bold disabled:opacity-30">−</button>
                <span className="px-4 py-2.5 text-[14px] font-black border-x border-gray-200">{safeQty}</span>
                <button onClick={() => setQty(Math.min(availableStock, safeQty + 1))} disabled={safeQty >= availableStock} className="px-3 py-2.5 text-gray-500 hover:text-orange-500 font-bold disabled:opacity-30">+</button>
              </div>
              <button onClick={afterAdd} className="flex-1 bg-orange-500 hover:bg-orange-600 text-white py-3 rounded text-[14px] font-black transition-colors flex items-center justify-center gap-2" disabled={!canBuy || addingId === product?.id}>
                {addingId === product?.id ? <LoadingSpinner size={16} className="text-white" /> : <><ShoppingCart size={16} /> Ajouter</>}
              </button>
              <button onClick={handleBuyNow} className="bg-[#0d1b2a] hover:bg-[#1a2e45] text-white py-3 px-5 rounded text-[14px] font-black transition-colors flex items-center justify-center gap-2 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed" disabled={!canBuy || isOwnShop} title={isOwnShop ? "Votre propre boutique" : undefined}>
                <Zap size={16} /> Acheter maintenant
              </button>
            </div>

            {/* Delivery info */}
            <div className="rounded-lg bg-gray-50 p-4 grid grid-cols-2 gap-3 text-[12px]">
              <div className="flex items-center gap-2"><Truck size={16} className="text-orange-500" /><div><div className="font-bold text-[#0d1b2a]">Livraison</div><div className="text-gray-400">Dakar: 24h · National: 72h</div></div></div>
              <div className="flex items-center gap-2"><RotateCcw size={16} className="text-orange-500" /><div><div className="font-bold text-[#0d1b2a]">Retour</div><div className="text-gray-400">15 jours satisfait ou remboursé</div></div></div>
              <div className="flex items-center gap-2"><ShieldCheck size={16} className="text-orange-500" /><div><div className="font-bold text-[#0d1b2a]">Paiement</div><div className="text-gray-400">Wave, OM, Visa, PayPal</div></div></div>
              <div className="flex items-center gap-2"><Headphones size={16} className="text-orange-500" /><div><div className="font-bold text-[#0d1b2a]">Support</div><div className="text-gray-400">Chat & WhatsApp 24/7</div></div></div>
            </div>
          </div>

          {/* Supplier card — MODIFICATION ICI : données de la boutique via l'API */}
          <div className={`bg-white rounded-lg shadow-sm p-5 ${detailShopLoading ? 'animate-pulse' : ''}`}>
            <div className="flex items-center gap-3 mb-4">
              <img src={detailShop.logo} alt="" className="w-12 h-12 rounded object-cover" />
              <div>
                <div className="text-[13px] font-black text-[#0d1b2a]">{detailShop.name || product.shop_name}</div>
                <div className="text-[11px] text-gray-400">{detailShop.address || ''}</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center text-[11px]">
              {[
                ['Vendeur depuis', detailShop.date_created ? new Date(detailShop.date_created).getFullYear().toString() : '-'],
                ['Produits', (detailShop.total_products || 0).toLocaleString()],
                ['Ventes', (detailShop.number_sale || 0).toLocaleString()],
              ].map(([label, value]) => <div key={label} className="rounded bg-gray-50 p-2"><div className="font-black text-[#0d1b2a] text-[12px]">{value}</div><div className="text-gray-400">{label}</div></div>)}
            </div>
            <div className="flex gap-2 mt-3">
              <button
                onClick={handleContact}
                disabled={isOwnShop}
                title={isOwnShop ? 'Votre propre boutique' : 'Discuter avec le vendeur'}
                className="flex-1 rounded border border-orange-300 py-2.5 text-[12px] font-bold text-orange-500 hover:bg-orange-50 transition-colors disabled:opacity-40"
              >Contacter</button>
              {/* MODIFICATION ICI — navigation vers la page boutique */}
              <button onClick={() => onOpenShop?.(product.shop)} className="flex-1 rounded bg-[#0d1b2a] py-2.5 text-[12px] font-bold text-white hover:bg-orange-500 transition-colors">Voir le shop</button>
              <button onClick={handleQuote} disabled={isOwnShop} title={isOwnShop ? 'Votre propre boutique' : 'Négocier le prix via un devis'} className="flex-1 rounded bg-orange-500 py-2.5 text-[12px] font-bold text-white hover:bg-orange-600 transition-colors disabled:opacity-40">Devis</button>
            </div>
          </div>

          {/* Share */}
          <div className="bg-white rounded-lg shadow-sm p-5">
            <div className="text-[13px] font-bold text-gray-500 mb-3 flex items-center gap-2">
              <Share2 size={14} /> Partager
            </div>
            <div className="flex gap-2">
              <button className="flex items-center gap-1.5 px-4 py-2 rounded bg-[#1877F2] text-white text-[12px] font-bold hover:opacity-90 transition-opacity">
                <span className="text-[14px]">f</span> Facebook
              </button>
              <button className="flex items-center gap-1.5 px-4 py-2 rounded bg-black text-white text-[12px] font-bold hover:opacity-90 transition-opacity">
                <span className="text-[14px]">X</span> Twitter
              </button>
              <button className="flex items-center gap-1.5 px-4 py-2 rounded bg-[#25D366] text-white text-[12px] font-bold hover:opacity-90 transition-opacity">
                <span className="text-[14px]">📱</span> WhatsApp
              </button>
            </div>
          </div>

          {/* Quick specs */}
          <div className="bg-white rounded-lg shadow-sm p-5">
            <div className="text-[15px] font-black text-[#0d1b2a] mb-3">Aperçu rapide</div>
            <div className="space-y-2 text-[12px]">{detail.specs.slice(0, 4).map(([label, value]) => <div key={label} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0"><span className="text-gray-500">{label}</span><span className="font-bold text-[#0d1b2a]">{value}</span></div>)}</div>
            {detail.specs.length > 4 && <button onClick={() => setExpanded(!expanded)} className="mt-2 text-[12px] font-black text-orange-500 hover:underline">{expanded ? 'Voir moins' : `Voir +${detail.specs.length - 4} caractéristiques`}</button>}
            {expanded && <div className="mt-2 space-y-2 text-[12px]">{detail.specs.slice(4).map(([label, value]) => <div key={label} className="flex justify-between py-1.5 border-b border-gray-50 last:border-0"><span className="text-gray-500">{label}</span><span className="font-bold text-[#0d1b2a]">{value}</span></div>)}</div>}
          </div>
        </div>
      </div>

      {/* MODIFICATION ICI — Recommandations dynamiques (context: product_detail) */}
      {recommendedProducts.length > 0 && (
        <div className="max-w-[1300px] mx-auto px-4 pb-5">
          <div className="bg-white rounded-lg shadow-sm p-5">
            <div className="font-['Barlow_Condensed'] text-[20px] font-black text-[#0d1b2a] mb-4">Vous aimerez aussi</div>
            <div className="grid grid-cols-5 gap-2.5">
              {recommendedProducts.slice(0, 5).map((p, i) => <ProductCard key={`${p.id}-${i}`} product={p} onAddToCart={onAddToCart} onOpenProduct={onOpenProduct} addingId={addingId} favorited={isFavorited(p.id)} onToggleFavorite={toggleFavoriteCard} />)}
            </div>
          </div>
        </div>
      )}

      {/* Toast notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-[1300] rounded-lg bg-[#0d1b2a] px-5 py-3 text-[14px] font-bold text-white shadow-2xl transition-all duration-300">
          <div className="flex items-center gap-2">
            <ShoppingCart size={16} className="text-orange-500" />
            {toast}
          </div>
        </div>
      )}
      {buyNowItem && <BuyNowModal item={buyNowItem} onClose={() => setBuyNowItem(null)} />}
    </div>
  );
}
