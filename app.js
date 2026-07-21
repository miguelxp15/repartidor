// GAZIO Repartidores - App Logic

// Initial mock orders data based in Lima, Peru (lat, lng corresponding to Miraflores/San Isidro/Surco regions)
const DEFAULT_ORDERS = [
  {
    id: "GZ-9401",
    client: "Sofía Alva Carranza",
    phone: "+51987654321",
    address: "Av. Larco 450, Miraflores, Lima",
    lat: -12.1225,
    lng: -77.0298,
    product: "Balón Primax 10kg",
    price: 49.50,
    paymentMethod: "Efectivo",
    status: "Pendiente", // "Pendiente", "En ruta", "Entregado"
    deliveryTime: null,
    rating: null,
    notes: ""
  },
  {
    id: "GZ-9402",
    client: "Carlos Mendoza Silva",
    phone: "+51912345678",
    address: "Calle Los Libertadores 120, San Isidro, Lima",
    lat: -12.1054,
    lng: -77.0372,
    product: "Solgas 45kg (Premium)",
    price: 185.00,
    paymentMethod: "Yape/Plin",
    status: "Pendiente",
    deliveryTime: null,
    rating: null,
    notes: ""
  },
  {
    id: "GZ-9403",
    client: "Clara Domínguez Rios",
    phone: "+51934567890",
    address: "Av. Caminos del Inca 845, Surco, Lima",
    lat: -12.1315,
    lng: -76.9842,
    product: "Balón Repsol 10kg",
    price: 52.00,
    paymentMethod: "Tarjeta",
    status: "Pendiente",
    deliveryTime: null,
    rating: null,
    notes: ""
  },
  {
    id: "GZ-9404",
    client: "Ricardo Palma Bardales",
    phone: "+51922334455",
    address: "Av. Arequipa 4800, Miraflores, Lima",
    lat: -12.1158,
    lng: -77.0274,
    product: "Balón Primax 15kg",
    price: 75.00,
    paymentMethod: "Efectivo",
    status: "Entregado",
    deliveryTime: "14:25 - 21/07/2025",
    rating: 5,
    notes: "Todo perfecto. El cliente dejó propina."
  }
];

// State Manager
class StateManager {
  constructor() {
    this.orders = this.loadState() || DEFAULT_ORDERS;
    this.currentTab = 'Pendiente'; // 'Pendiente', 'En ruta', 'Entregado'
    this.activeOrderId = null; // Currently selected active order ID
    this.driverLocation = { lat: -12.1180, lng: -77.0150 }; // Simulated starting location of the driver in Lima
    this.saveState();
  }

  loadState() {
    const saved = localStorage.getItem('gazio_driver_orders');
    return saved ? JSON.parse(saved) : null;
  }

  saveState() {
    localStorage.setItem('gazio_driver_orders', JSON.stringify(this.orders));
  }

  getOrdersByStatus(status) {
    return this.orders.filter(order => order.status === status);
  }

  updateOrderStatus(orderId, newStatus, extraData = {}) {
    this.orders = this.orders.map(order => {
      if (order.id === orderId) {
        return { ...order, status: newStatus, ...extraData };
      }
      return order;
    });
    this.saveState();

    // Simulate Sync to SaaS endpoints
    this.syncWithBackend(orderId, newStatus, extraData);
  }

  async syncWithBackend(orderId, status, extraData) {
    console.log(`[Sync] Sincronizando pedido ${orderId} con estado: ${status}`);
    // Intercept standard fetch/REST API requests
    try {
      const response = await fetch(`https://api.gazio.pe/v1/deliveries/${orderId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status, ...extraData })
      });
      const result = await response.json();
      console.log('[Sync] Servidor respondió:', result);
    } catch (err) {
      console.log('[Sync] Falló conexión directa (modo offline activado), la PWA guardó los cambios localmente.');
    }
  }
}

// Global App Instance
const appState = new StateManager();
let map = null;
let driverMarker = null;
let clientMarkers = {};
let routingLine = null;

// Mock Fetch Interceptor for seamless local simulation
const originalFetch = window.fetch;
window.fetch = async function(url, options) {
  if (url.includes('api.gazio.pe')) {
    // Return mock response
    return new Response(JSON.stringify({
      success: true,
      message: "Operación simulada con éxito",
      timestamp: new Date().toISOString()
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }
  return originalFetch.apply(this, arguments);
};

// Map Management
function initMap() {
  // Center around Driver Simulated starting point
  map = L.map('map', {
    zoomControl: false,
    attributionControl: false
  }).setView([appState.driverLocation.lat, appState.driverLocation.lng], 14);

  // Load beautiful Dark Tiles
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19
  }).addTo(map);

  // Render Custom Driver Marker
  const driverIcon = L.divIcon({
    html: `<div class="relative flex items-center justify-center">
             <div class="absolute w-10 h-10 bg-orange-500/20 rounded-full animate-ping"></div>
             <div class="relative w-8 h-8 bg-slate-900 border-2 border-orange-500 rounded-full flex items-center justify-center shadow-lg">
               <i class="fa-solid fa-truck text-orange-500 text-xs"></i>
             </div>
           </div>`,
    className: '',
    iconSize: [40, 40],
    iconAnchor: [20, 20]
  });

  driverMarker = L.marker([appState.driverLocation.lat, appState.driverLocation.lng], { icon: driverIcon }).addTo(map);
  driverMarker.bindPopup('<b class="text-slate-900">Tú (Repartidor GAZIO)</b>');

  // Update map visual markers based on the current active route or all pending orders
  updateMapMarkers();
}

function updateMapMarkers() {
  if (!map) return;

  // Clear existing client markers
  Object.values(clientMarkers).forEach(marker => map.removeLayer(marker));
  clientMarkers = {};

  if (routingLine) {
    map.removeLayer(routingLine);
    routingLine = null;
  }

  const enRutaOrders = appState.getOrdersByStatus('En ruta');

  if (enRutaOrders.length > 0) {
    // Focused on active Route
    const activeOrder = enRutaOrders[0];
    appState.activeOrderId = activeOrder.id;

    // Show active route banner
    const banner = document.getElementById('active-route-banner');
    document.getElementById('active-route-client').textContent = `${activeOrder.client} - ${activeOrder.product}`;
    banner.classList.remove('hidden');
    setTimeout(() => {
      banner.classList.remove('opacity-0', '-translate-y-2');
    }, 10);

    // Render Client Marker in Active mode
    const activeClientIcon = L.divIcon({
      html: `<div class="relative flex items-center justify-center">
               <div class="absolute w-10 h-10 bg-emerald-500/30 rounded-full animate-pulse"></div>
               <div class="relative w-8 h-8 bg-slate-900 border-2 border-emerald-400 rounded-full flex items-center justify-center shadow-lg">
                 <i class="fa-solid fa-user-pin text-emerald-400 text-sm"></i>
               </div>
             </div>`,
      className: '',
      iconSize: [40, 40],
      iconAnchor: [20, 20]
    });

    const marker = L.marker([activeOrder.lat, activeOrder.lng], { icon: activeClientIcon }).addTo(map);
    marker.bindPopup(`<div class="text-slate-900 p-1">
      <b class="text-sm font-bold text-orange-600 block">${activeOrder.client}</b>
      <span class="text-xs text-slate-600 block">${activeOrder.address}</span>
      <span class="text-xs bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded mt-1 inline-block">${activeOrder.product}</span>
    </div>`);
    clientMarkers[activeOrder.id] = marker;

    // Draw routing line from driver location to active client
    const points = [
      [appState.driverLocation.lat, appState.driverLocation.lng],
      [activeOrder.lat, activeOrder.lng]
    ];
    routingLine = L.polyline(points, {
      color: '#10b981', // Emerald green
      weight: 4,
      opacity: 0.8,
      dashArray: '8, 8',
      lineJoin: 'round'
    }).addTo(map);

    // Zoom out map to show both markers
    const group = new L.featureGroup([driverMarker, marker]);
    map.fitBounds(group.getBounds().pad(0.2));

    // Update Quick Action button URLs dynamically
    updateQuickActions(activeOrder);

  } else {
    // No active route, hide banner and show standard pending/active orders
    const banner = document.getElementById('active-route-banner');
    banner.classList.add('opacity-0', '-translate-y-2');
    setTimeout(() => {
      banner.classList.add('hidden');
    }, 300);

    // Show normal pending client markers
    const pendingOrders = appState.getOrdersByStatus('Pendiente');
    pendingOrders.forEach(order => {
      const normalClientIcon = L.divIcon({
        html: `<div class="relative flex items-center justify-center">
                 <div class="relative w-8 h-8 bg-slate-900 border-2 border-orange-500 rounded-full flex items-center justify-center shadow-lg hover:scale-110 transition-transform">
                   <i class="fa-solid fa-location-dot text-orange-500 text-sm"></i>
                 </div>
               </div>`,
        className: '',
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      const marker = L.marker([order.lat, order.lng], { icon: normalClientIcon }).addTo(map);
      marker.bindPopup(`<div class="text-slate-900 p-1">
        <b class="text-sm font-bold text-orange-600 block">${order.client}</b>
        <span class="text-xs text-slate-600 block">${order.address}</span>
        <button onclick="startDelivery('${order.id}')" class="mt-2 w-full bg-orange-500 hover:bg-orange-600 text-white font-bold py-1.5 px-3 rounded text-xs transition-colors">
          Iniciar Entrega
        </button>
      </div>`);
      clientMarkers[order.id] = marker;
    });

    // Reset Quick Actions to hidden or default state
    updateQuickActions(null);

    // Recenter map on driver
    map.setView([appState.driverLocation.lat, appState.driverLocation.lng], 14);
  }
}

// Quick Actions Handler
function updateQuickActions(order) {
  const quickActions = document.getElementById('quick-actions-bar');
  if (order) {
    // Show and update hrefs
    quickActions.classList.remove('translate-x-20', 'opacity-0');

    // Call: href="tel:+51..."
    document.getElementById('action-call').setAttribute('href', `tel:${order.phone}`);

    // WhatsApp: wa.me with custom text
    const waText = encodeURIComponent(`Hola ${order.client}, soy tu repartidor GAZIO. Estoy en camino a tu dirección con tu pedido de: ${order.product}.`);
    document.getElementById('action-whatsapp').setAttribute('href', `https://wa.me/${order.phone}?text=${waText}`);

    // GPS: Google Maps Direction link
    document.getElementById('action-gps').setAttribute('href', `https://www.google.com/maps/dir/?api=1&destination=${order.lat},${order.lng}&travelmode=driving`);
  } else {
    // Slide out / hide
    quickActions.classList.add('translate-x-20', 'opacity-0');
  }
}

// UI State & Tabs Handler
function renderTabs() {
  const tabs = [
    { id: 'tab-pendientes', status: 'Pendiente', badgeId: 'badge-pendientes' },
    { id: 'tab-enruta', status: 'En ruta', badgeId: 'badge-enruta' },
    { id: 'tab-entregados', status: 'Entregado', badgeId: 'badge-entregados' }
  ];

  tabs.forEach(tab => {
    const element = document.getElementById(tab.id);
    const count = appState.getOrdersByStatus(tab.status).length;

    // Update Badge Count
    const badge = document.getElementById(tab.badgeId);
    badge.textContent = count;
    if (count === 0) {
      badge.classList.add('bg-slate-800', 'text-slate-500');
      badge.classList.remove('bg-orange-500/20', 'text-orange-500', 'bg-emerald-500/20', 'text-emerald-400');
    } else {
      badge.classList.remove('bg-slate-800', 'text-slate-500');
      if (tab.status === 'Pendiente') {
        badge.classList.add('bg-orange-500/20', 'text-orange-500');
      } else if (tab.status === 'En ruta') {
        badge.classList.add('bg-emerald-500/20', 'text-emerald-400');
      } else {
        badge.classList.add('bg-slate-700', 'text-slate-300');
      }
    }

    // Toggle active border styling
    if (appState.currentTab === tab.status) {
      element.classList.add('tab-active');
      element.classList.remove('text-slate-400');
    } else {
      element.classList.remove('tab-active');
      element.classList.add('text-slate-400');
    }
  });

  renderOrdersList();
}

// Orders Cards Render Engine
function renderOrdersList() {
  const container = document.getElementById('orders-list-container');
  const currentOrders = appState.getOrdersByStatus(appState.currentTab);

  if (currentOrders.length === 0) {
    let emptyMsg = "";
    let iconClass = "";

    if (appState.currentTab === 'Pendiente') {
      emptyMsg = "No tienes pedidos pendientes de asignación.";
      iconClass = "fa-solid fa-clipboard-check text-slate-600";
    } else if (appState.currentTab === 'En ruta') {
      emptyMsg = "No tienes ninguna entrega activa en curso.";
      iconClass = "fa-solid fa-truck-fast text-slate-600";
    } else {
      emptyMsg = "Aún no has completado entregas hoy.";
      iconClass = "fa-solid fa-clock-rotate-left text-slate-600";
    }

    container.innerHTML = `
      <div class="flex flex-col items-center justify-center h-full py-12 text-slate-500">
        <i class="${iconClass} text-4xl mb-3"></i>
        <p class="text-sm font-medium px-6 text-center">${emptyMsg}</p>
      </div>
    `;
    return;
  }

  container.innerHTML = '';
  currentOrders.forEach(order => {
    let actionButtonHtml = '';

    if (order.status === 'Pendiente') {
      actionButtonHtml = `
        <button onclick="startDelivery('${order.id}')" class="mt-4 w-full bg-orange-500 hover:bg-orange-600 active:scale-[0.98] transition-all text-white font-extrabold py-3 px-4 rounded-xl text-sm flex items-center justify-center space-x-2 shadow-lg shadow-orange-500/20">
          <i class="fa-solid fa-circle-play text-base"></i>
          <span>Iniciar Entrega en Ruta</span>
        </button>
      `;
    } else if (order.status === 'En ruta') {
      actionButtonHtml = `
        <div class="mt-4 grid grid-cols-2 gap-2">
          <a href="tel:${order.phone}" class="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center space-x-1.5 border border-slate-700">
            <i class="fa-solid fa-phone text-emerald-400"></i>
            <span>Llamar</span>
          </a>
          <button onclick="openDeliveryModal('${order.id}')" class="bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] transition-all text-white font-extrabold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center space-x-1.5 shadow-lg shadow-emerald-600/10">
            <i class="fa-solid fa-circle-check text-sm"></i>
            <span>Entregar Pedido</span>
          </button>
        </div>
      `;
    } else if (order.status === 'Entregado') {
      // Historical Details
      let ratingStars = '';
      for (let i = 1; i <= 5; i++) {
        if (i <= (order.rating || 5)) {
          ratingStars += '<i class="fa-solid fa-star text-amber-400 text-xs mr-0.5"></i>';
        } else {
          ratingStars += '<i class="fa-regular fa-star text-slate-600 text-xs mr-0.5"></i>';
        }
      }

      actionButtonHtml = `
        <div class="mt-3 pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-2 text-[11px] text-slate-400">
          <div>
            <span class="block font-semibold uppercase text-slate-500 tracking-wider">Hora Entregado:</span>
            <span class="font-bold text-slate-300"><i class="fa-solid fa-clock text-orange-500/80 mr-1"></i> ${order.deliveryTime || 'N/A'}</span>
          </div>
          <div>
            <span class="block font-semibold uppercase text-slate-500 tracking-wider">Calificación:</span>
            <span class="flex items-center mt-0.5">${ratingStars}</span>
          </div>
        </div>
        ${order.notes ? `
          <div class="mt-2.5 bg-slate-950 p-2 rounded-lg border border-slate-850 text-xs text-slate-400">
            <strong class="text-slate-300">Nota:</strong> ${order.notes}
          </div>
        ` : ''}
      `;
    }

    const card = document.createElement('div');
    card.className = `bg-slate-950/80 hover:bg-slate-950 border ${order.status === 'En ruta' ? 'border-emerald-500/40 bg-slate-950' : 'border-slate-800/60'} rounded-2xl p-4 transition-all shadow-xl`;
    card.innerHTML = `
      <div class="flex items-start justify-between">
        <div>
          <span class="text-[10px] bg-slate-800 border border-slate-700 text-slate-400 font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">${order.id}</span>
          <h3 class="text-base font-black text-slate-100 mt-1.5 leading-tight">${order.client}</h3>
          <p class="text-xs text-slate-400 mt-1 flex items-center">
            <i class="fa-solid fa-map-pin text-orange-500 mr-1.5 text-sm shrink-0"></i>
            <span class="truncate max-w-[200px]">${order.address}</span>
          </p>
        </div>
        <div class="text-right">
          <span class="text-xs bg-orange-500/10 text-orange-400 font-extrabold px-2 py-1 rounded-lg block">${order.product}</span>
          <span class="text-lg font-black text-slate-100 mt-1.5 block">S/ ${order.price.toFixed(2)}</span>
          <span class="text-[10px] text-slate-400 font-medium block mt-0.5">Pago: ${order.paymentMethod}</span>
        </div>
      </div>
      ${actionButtonHtml}
    `;

    container.appendChild(card);
  });
}

// Global actions exposed to onclick handlers
window.startDelivery = function(orderId) {
  // Move current "En ruta" deliveries back to "Pendiente" to avoid duplicates (one active route rule)
  const currentEnRuta = appState.getOrdersByStatus('En ruta');
  currentEnRuta.forEach(order => {
    appState.updateOrderStatus(order.id, 'Pendiente');
  });

  // Activate delivery
  appState.updateOrderStatus(orderId, 'En ruta');
  appState.currentTab = 'En ruta';

  // Play haptic feedback simulation
  if (navigator.vibrate) navigator.vibrate(100);

  renderTabs();
  updateMapMarkers();
};

// Confirm Delivery Modal Mechanics
window.openDeliveryModal = function(orderId) {
  const order = appState.orders.find(o => o.id === orderId);
  if (!order) return;

  appState.activeOrderId = orderId;

  // Set details inside form modal
  document.getElementById('modal-payment-amount').textContent = `S/ ${order.price.toFixed(2)}`;
  document.getElementById('modal-payment-method-badge').textContent = order.paymentMethod;
  document.getElementById('driver-notes').value = '';

  // Select initial radio matching expected payment method
  const radios = document.getElementsByName('payment_method');
  for (let r of radios) {
    if (r.value === order.paymentMethod || (order.paymentMethod.includes('Yape') && r.value === 'Yape/Plin')) {
      r.checked = true;
      r.closest('.payment-option').classList.add('border-emerald-500', 'bg-emerald-500/10');
    } else {
      r.closest('.payment-option').classList.remove('border-emerald-500', 'bg-emerald-500/10');
    }
  }

  // Reset rating stars to 5
  setModalStars(5);

  // Show modal with animation
  const modal = document.getElementById('delivery-modal');
  modal.classList.remove('hidden');
  setTimeout(() => {
    modal.classList.remove('opacity-0');
    modal.querySelector('.bg-slate-900').classList.remove('translate-y-full');
  }, 10);
};

function setModalStars(count) {
  document.getElementById('rating-value').value = count;
  const stars = document.querySelectorAll('.star-btn');
  stars.forEach(btn => {
    const val = parseInt(btn.getAttribute('data-val'));
    if (val <= count) {
      btn.innerHTML = '<i class="fa-solid fa-star text-amber-400"></i>';
    } else {
      btn.innerHTML = '<i class="fa-regular fa-star text-slate-600"></i>';
    }
  });
}

function closeDeliveryModal() {
  const modal = document.getElementById('delivery-modal');
  modal.querySelector('.bg-slate-900').classList.add('translate-y-full');
  modal.classList.add('opacity-0');
  setTimeout(() => {
    modal.classList.add('hidden');
  }, 300);
}

// Wire Event Listeners
document.addEventListener('DOMContentLoaded', () => {
  initMap();
  renderTabs();

  // Tab click listeners
  document.getElementById('tab-pendientes').addEventListener('click', () => {
    appState.currentTab = 'Pendiente';
    renderTabs();
  });
  document.getElementById('tab-enruta').addEventListener('click', () => {
    appState.currentTab = 'En ruta';
    renderTabs();
  });
  document.getElementById('tab-entregados').addEventListener('click', () => {
    appState.currentTab = 'Entregado';
    renderTabs();
  });

  // Modal Rating Star Buttons
  const stars = document.querySelectorAll('.star-btn');
  stars.forEach(btn => {
    btn.addEventListener('click', () => {
      const val = parseInt(btn.getAttribute('data-val'));
      setModalStars(val);
    });
  });

  // Radio button active styling custom handler
  const radioLabels = document.querySelectorAll('.payment-option');
  radioLabels.forEach(label => {
    label.addEventListener('click', () => {
      radioLabels.forEach(l => l.classList.remove('border-emerald-500', 'bg-emerald-500/10'));
      label.classList.add('border-emerald-500', 'bg-emerald-500/10');
    });
  });

  // Close/Cancel Modal
  document.getElementById('close-modal-btn').addEventListener('click', closeDeliveryModal);
  document.getElementById('cancel-delivery-btn').addEventListener('click', closeDeliveryModal);

  // Delivery Form Submission
  document.getElementById('delivery-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!appState.activeOrderId) return;

    const notes = document.getElementById('driver-notes').value;
    const rating = parseInt(document.getElementById('rating-value').value);

    // Get checked payment method
    let finalPaymentMethod = 'Efectivo';
    const radios = document.getElementsByName('payment_method');
    for (let r of radios) {
      if (r.checked) {
        finalPaymentMethod = r.value;
        break;
      }
    }

    const now = new Date();
    const formattedDate = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')} - ${now.getDate().toString().padStart(2, '0')}/${(now.getMonth()+1).toString().padStart(2, '0')}/${now.getFullYear()}`;

    // Update order state
    appState.updateOrderStatus(appState.activeOrderId, 'Entregado', {
      deliveryTime: formattedDate,
      rating: rating,
      notes: notes,
      paymentMethod: finalPaymentMethod // Record actual payment method used
    });

    // Close Modal and show Entregados Tab
    closeDeliveryModal();
    appState.currentTab = 'Entregado';

    if (navigator.vibrate) navigator.vibrate([100, 50, 100]); // Success vibration

    renderTabs();
    updateMapMarkers();
  });

  // Recenter Map on Driver Clicking Recenter Button
  document.getElementById('recenter-btn').addEventListener('click', () => {
    if (map) {
      map.setView([appState.driverLocation.lat, appState.driverLocation.lng], 15);
      driverMarker.openPopup();
    }
  });

  // Refresh route simulation
  document.getElementById('refresh-route-btn').addEventListener('click', () => {
    const btnIcon = document.querySelector('#refresh-route-btn i');
    btnIcon.classList.add('animate-spin');
    setTimeout(() => {
      btnIcon.classList.remove('animate-spin');
      updateMapMarkers();
    }, 800);
  });
});
