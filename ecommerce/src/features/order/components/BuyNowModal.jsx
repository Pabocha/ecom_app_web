import { useEffect, useMemo, useState } from 'react';
import { X, MapPin, Plus, Truck, Ship, Plane, CreditCard, Tag, Phone, ShoppingBag } from 'lucide-react';
import { formatPrice } from '@/utils/helpers';
import { useAddresses } from '@/features/profile/hooks/useProfile';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useOrderCheckout } from '@/features/order/hooks/useOrderCheckout';
import { usePaymentMethods } from '@/features/payment/hooks/usePaymentMethods';
import { resolveCountry } from '@/features/payment/utils/helpers';
import { shippingMethods } from '@/data/shippingMethods';
import AddressCard from '@/components/shared/AddressCard';
import ModalAddressForm from '@/features/profile/components/ModalAddressForm';

const inputClass =
  'w-full rounded-lg border-2 border-gray-200 px-3 py-2.5 text-[13px] transition-colors focus:border-orange-500 focus:outline-none';

function couponErrorFrom(error) {
  const data = error?.response?.data;
  const raw = data?.coupon_code;
  if (!raw) return null;
  return Array.isArray(raw) ? raw[0] : String(raw);
}

function previewErrorFrom(error) {
  const data = error?.response?.data;
  if (!data) return error?.message || null;
  if (typeof data === 'string') return data;
  if (data.detail || data.error) return data.detail || data.error;
  const first = Object.values(data)[0];
  if (Array.isArray(first)) return typeof first[0] === 'string' ? first[0] : JSON.stringify(first[0]);
  return typeof first === 'string' ? first : null;
}

/**
 * Achat direct depuis la fiche produit : commande + paiement sans passer par le panier
 * (le panier n'est ni modifie ni vide).
 *
 * item : { productId, variantId?, name, image, variantLabel?, qty }
 */
export default function BuyNowModal({ item, onClose }) {
  const { user } = useAuth();
  const { addresses, isLoading: isLoadingAddresses, addMutation, updateMutation } = useAddresses();

  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [addressModal, setAddressModal] = useState(null); // null | { address }
  const [shippingMethod, setShippingMethod] = useState('standard');
  const [transportMode, setTransportMode] = useState('road');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [couponError, setCouponError] = useState(null);
  const [selectedPaymentId, setSelectedPaymentId] = useState(null);
  const [payer, setPayer] = useState({ first_name: '', last_name: '', phone_number: '' });
  const [payerFromAddressId, setPayerFromAddressId] = useState(null);

  const address = useMemo(() => {
    if (!addresses?.length) return null;
    return addresses.find((a) => a.id === selectedAddressId)
      || addresses.find((a) => a.is_default)
      || addresses[0];
  }, [addresses, selectedAddressId]);

  // Pre-remplit les infos du payeur avec celles de l'adresse retenue (modifiables ensuite).
  if (address && payerFromAddressId !== address.id) {
    setPayerFromAddressId(address.id);
    setPayer({
      first_name: address.first_name || user?.first_name || '',
      last_name: address.last_name || user?.last_name || '',
      phone_number: address.phone_number || user?.phone_number || '',
    });
  }

  const country = resolveCountry(user?.country, address?.country);
  const { methods: paymentMethods } = usePaymentMethods({ country });
  const paymentMethod = paymentMethods.find((m) => m.id === selectedPaymentId) || paymentMethods[0] || null;

  const lineItems = useMemo(() => [
    item.variantId
      ? { is_variant_item: true, variant_id: item.variantId, qty: item.qty }
      : { is_variant_item: false, id: item.productId, qty: item.qty },
  ], [item.variantId, item.productId, item.qty]);

  const {
    previewMutation,
    previewData,
    effectiveTransportMode,
    submitMutation,
    submitOrder,
    error: submitError,
  } = useOrderCheckout({
    cartItems: lineItems,
    selectedAddress: address,
    paymentMethod,
    shippingMethod,
    transportMode,
    couponCode: appliedCoupon,
    paymentDetails: payer,
    // pas de clearMutation : l'achat direct ne touche pas au panier
  });

  // Recalcul serveur (prix, paliers, promo, coupon, livraison) a chaque changement.
  useEffect(() => {
    if (!address?.id) return;
    previewMutation.mutate(undefined, {
      onError: (error) => {
        const msg = couponErrorFrom(error);
        if (msg && appliedCoupon) {
          setCouponError(msg);
          setAppliedCoupon(''); // relance l'apercu sans le coupon
        }
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address?.id, shippingMethod, transportMode, appliedCoupon, item.qty, item.variantId]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !submitMutation.isPending) onClose(); };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, submitMutation.isPending]);

  const applyCoupon = () => {
    const code = couponInput.trim();
    if (!code) return;
    setCouponError(null);
    setAppliedCoupon(code);
  };

  const removeCoupon = () => {
    setAppliedCoupon('');
    setCouponInput('');
    setCouponError(null);
  };

  const isInternational = previewData?.shipping?.is_international ?? false;
  const line = previewData?.lines?.[0];
  const subtotal = previewData?.subtotal ?? null;
  const discount = Number(previewData?.discount || 0);
  const deliveryCost = previewData?.shipping?.delivery_cost ?? previewData?.delivery_cost ?? null;
  const total = previewData?.total_amount ?? null;
  const isPreviewLoading = previewMutation.isPending;
  const previewError = previewMutation.isError && !couponErrorFrom(previewMutation.error)
    ? previewErrorFrom(previewMutation.error)
    : null;
  const payerValid = payer.first_name.trim() && payer.last_name.trim() && payer.phone_number.trim();
  const canSubmit = !!address && !!paymentMethod && payerValid && previewData && !previewMutation.isError
    && !isPreviewLoading && !submitMutation.isPending;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (canSubmit) submitOrder();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
      <form onSubmit={handleSubmit} className="relative w-full max-w-[960px] my-6 bg-gray-50 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between bg-[#0d1b2a] px-5 py-3.5">
          <h2 className="text-[16px] font-black text-white flex items-center gap-2">
            <ShoppingBag size={18} className="text-orange-400" /> Acheter maintenant
          </h2>
          <button type="button" onClick={onClose} disabled={submitMutation.isPending}
            className="text-white/70 hover:text-white disabled:opacity-40" aria-label="Fermer">
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_330px] gap-4 p-4">
          <div className="space-y-4">
            {/* Article */}
            <section className="bg-white rounded-lg p-4 flex items-center gap-3">
              <div className="h-16 w-16 rounded-lg bg-gray-100 overflow-hidden shrink-0">
                {item.image && <img src={item.image} alt={item.name} className="h-full w-full object-cover" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[14px] font-bold text-[#0d1b2a] truncate">{item.name}</p>
                {item.variantLabel && <p className="text-[11px] text-gray-400 mt-0.5">{item.variantLabel}</p>}
                <p className="text-[12px] text-gray-500 mt-0.5">
                  Qté : {item.qty}
                  {line?.unit_price != null && <> · {formatPrice(line.unit_price)} / unité</>}
                </p>
              </div>
              <p className="text-[14px] font-black text-[#0d1b2a] whitespace-nowrap">
                {line?.line_total != null ? formatPrice(line.line_total) : '—'}
              </p>
            </section>

            {/* Adresse */}
            <section className="bg-white rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-[15px] font-black text-[#0d1b2a] flex items-center gap-2">
                  <MapPin size={16} className="text-orange-500" /> Adresse de livraison
                </h3>
                <button type="button" onClick={() => setAddressModal({ address: null })}
                  className="text-[12px] font-bold text-orange-500 hover:text-orange-600 flex items-center gap-1">
                  <Plus size={14} /> Ajouter
                </button>
              </div>
              {isLoadingAddresses && <p className="text-[13px] text-gray-400 py-4 text-center">Chargement des adresses…</p>}
              {!isLoadingAddresses && !addresses?.length && (
                <p className="text-[13px] text-gray-400 py-4 text-center">Ajoutez une adresse pour continuer.</p>
              )}
              {!isLoadingAddresses && addresses?.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[260px] overflow-y-auto">
                  {addresses.map((addr) => (
                    <AddressCard
                      key={addr.id}
                      address={addr}
                      selected={addr.id === address?.id}
                      onSelect={() => setSelectedAddressId(addr.id)}
                      showRadio
                      showActions={addr.id === address?.id}
                      onEdit={() => setAddressModal({ address: addr })}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Livraison */}
            <section className="bg-white rounded-lg p-4">
              {!isInternational ? (
                <>
                  <h3 className="text-[15px] font-black text-[#0d1b2a] flex items-center gap-2 mb-3">
                    <Truck size={16} className="text-orange-500" /> Livraison
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    {shippingMethods.map((m) => (
                      <button key={m.id} type="button" onClick={() => setShippingMethod(m.id)}
                        className={`rounded-lg border-2 p-3 text-left transition-all ${shippingMethod === m.id ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:border-gray-300'}`}>
                        <div className="text-[13px] font-black text-[#0d1b2a]">{m.label}</div>
                        <div className="text-[11px] text-gray-400">{m.description}</div>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <h3 className="text-[15px] font-black text-[#0d1b2a] flex items-center gap-2 mb-3">
                    <Ship size={16} className="text-orange-500" /> Transport international
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    {[{ id: 'sea', label: 'Mer', desc: 'Voie maritime', Icon: Ship }, { id: 'air', label: 'Air', desc: 'Voie aérienne', Icon: Plane }].map(({ id, label, desc, Icon }) => (
                      <button key={id} type="button" onClick={() => setTransportMode(id)}
                        className={`flex items-center gap-2 rounded-lg border-2 p-3 text-left transition-all ${effectiveTransportMode === id ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:border-gray-300'}`}>
                        <Icon size={18} className={effectiveTransportMode === id ? 'text-orange-500' : 'text-gray-400'} />
                        <div>
                          <div className="text-[13px] font-black text-[#0d1b2a]">{label}</div>
                          <div className="text-[11px] text-gray-400">{desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>

            {/* Paiement */}
            <section className="bg-white rounded-lg p-4">
              <h3 className="text-[15px] font-black text-[#0d1b2a] flex items-center gap-2 mb-3">
                <CreditCard size={16} className="text-orange-500" /> Moyen de paiement
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
                {paymentMethods.map((m) => (
                  <button key={m.id} type="button" onClick={() => setSelectedPaymentId(m.id)}
                    className={`flex items-center gap-2 rounded-lg border-2 p-2.5 text-left transition-all ${paymentMethod?.id === m.id ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:border-gray-300'}`}>
                    <span className="h-7 w-10 rounded bg-white border border-gray-100 flex items-center justify-center shrink-0">
                      {m.logo
                        ? <img src={m.logo} alt={m.name} className="max-h-5 max-w-8 object-contain" />
                        : <span className="text-[14px] font-black text-gray-300">{m.name?.charAt(0)?.toUpperCase()}</span>}
                    </span>
                    <span className="text-[12px] font-black text-[#0d1b2a] truncate">{m.name}</span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input className={inputClass} placeholder="Prénom" value={payer.first_name}
                  onChange={(e) => setPayer({ ...payer, first_name: e.target.value })} required />
                <input className={inputClass} placeholder="Nom" value={payer.last_name}
                  onChange={(e) => setPayer({ ...payer, last_name: e.target.value })} required />
                <div className="relative col-span-2">
                  <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="tel" className={`${inputClass} pl-9`} placeholder="+221 77 123 45 67" value={payer.phone_number}
                    onChange={(e) => setPayer({ ...payer, phone_number: e.target.value })} required />
                </div>
              </div>
            </section>
          </div>

          {/* Resume */}
          <aside className="bg-white rounded-lg p-4 h-fit md:sticky md:top-4 space-y-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Tag size={15} className="text-orange-500" />
                <span className="text-[13px] font-bold text-[#0d1b2a]">Code promo</span>
              </div>
              {appliedCoupon && !couponError ? (
                <div className="flex items-center justify-between rounded-lg bg-green-50 px-3 py-2 text-[12px] text-green-700">
                  <span className="font-bold">{appliedCoupon}{discount > 0 ? ` · -${formatPrice(discount)}` : ''}</span>
                  <button type="button" onClick={removeCoupon} className="font-bold hover:underline">Retirer</button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input className={`${inputClass} flex-1`} placeholder="Entrez votre code" value={couponInput}
                    onChange={(e) => { setCouponInput(e.target.value); setCouponError(null); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }} />
                  <button type="button" onClick={applyCoupon} disabled={!couponInput.trim() || !address}
                    className="rounded-lg bg-orange-500 px-3 text-[12px] font-black text-white hover:bg-orange-600 disabled:bg-gray-300">
                    Appliquer
                  </button>
                </div>
              )}
              {couponError && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">{couponError}</p>}
            </div>

            <div className="space-y-2 text-[13px] border-t border-gray-100 pt-3">
              <div className="flex justify-between text-gray-500">
                <span>Sous-total</span>
                <span className="font-bold text-[#0d1b2a]">{subtotal != null ? formatPrice(subtotal) : '—'}</span>
              </div>
              <div className="flex justify-between text-gray-500">
                <span>Livraison{previewData?.shipping?.estimated_days ? ` (${previewData.shipping.estimated_days})` : ''}</span>
                <span className="font-bold text-[#0d1b2a]">
                  {isPreviewLoading ? <span className="italic text-gray-400">Calcul…</span>
                    : deliveryCost == null ? '—'
                    : Number(deliveryCost) === 0 ? 'Gratuite' : formatPrice(deliveryCost)}
                </span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-green-600">
                  <span>Réduction</span>
                  <span className="font-bold">-{formatPrice(discount)}</span>
                </div>
              )}
            </div>

            <div className="flex justify-between items-end border-t border-gray-100 pt-3">
              <span className="text-[14px] font-black text-[#0d1b2a]">Total à payer</span>
              <span className="font-['Barlow_Condensed'] text-[28px] font-black text-orange-500">
                {isPreviewLoading ? <span className="text-[18px] italic text-gray-400">Calcul…</span>
                  : total != null ? formatPrice(total) : '—'}
              </span>
            </div>

            <button type="submit" disabled={!canSubmit}
              className="w-full rounded bg-orange-500 py-3 text-[14px] font-black text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-gray-300 flex items-center justify-center gap-2">
              {submitMutation.isPending ? 'Traitement en cours…' : <><ShoppingBag size={17} /> Confirmer et payer</>}
            </button>
            {!address && !isLoadingAddresses && (
              <p className="text-[11px] text-gray-400 text-center">Une adresse de livraison est nécessaire.</p>
            )}

            {(previewError || submitError) && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-[12px] text-red-700">
                {submitError || previewError}
              </div>
            )}
          </aside>
        </div>
      </form>

      {addressModal && (
        <ModalAddressForm
          address={addressModal.address}
          onClose={() => setAddressModal(null)}
          addMutation={addMutation}
          updateMutation={updateMutation}
        />
      )}
    </div>
  );
}
