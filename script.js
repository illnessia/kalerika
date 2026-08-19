/* ============================================
   GALAXY GALLERY — IndexedDB Photo Vault
   ============================================ */

// ---------- IndexedDB Setup ----------
let db;
const DB_NAME = "GalaxyGalleryDB";
const DB_VERSION = 1;
const STORE_NAME = "photos";

function initDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
            const database = e.target.result;
            if (!database.objectStoreNames.contains(STORE_NAME)) {
                const store = database.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
                store.createIndex("name", "name", { unique: false });
                store.createIndex("createdAt", "createdAt", { unique: false });
            }
        };
        req.onsuccess = (e) => { db = e.target.result; resolve(db); };
        req.onerror = () => { reject("Gagal membuka database"); };
    });
}

// ---------- State ----------
let galleryData = [];
let filteredData = [];
let currentIndex = 0;
let currentSort = 'newest';
let searchQuery = '';
let showFavoritesOnly = false;
let slideshowInterval = null;
let isSlideshowPlaying = false;

// Zoom and Pan State
let zoomScale = 1.0;
let panX = 0;
let panY = 0;
let isDragging = false;
let startX = 0;
let startY = 0;

// ---------- DOM References ----------
const imageInput = document.getElementById('imageInput');
const uploadZone = document.getElementById('uploadZone');
const browseBtn = document.getElementById('browseBtn');
const galleryContainer = document.getElementById('galleryContainer');
const emptyState = document.getElementById('emptyState');
const toolbar = document.getElementById('toolbar');
const totalCount = document.getElementById('totalCount');
const storageSize = document.getElementById('storageSize');
const searchInput = document.getElementById('searchInput');
const sortSelect = document.getElementById('sortSelect');
const clearAllBtn = document.getElementById('clearAllBtn');
const filterFavBtn = document.getElementById('filterFavBtn');

const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightboxImg');
const lightboxStage = document.getElementById('lightboxStage');
const closeBtn = document.getElementById('closeBtn');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const downloadBtn = document.getElementById('downloadBtn');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const deleteLbBtn = document.getElementById('deleteLbBtn');
const lightboxName = document.getElementById('lightboxName');
const currentIndexLabel = document.getElementById('currentIndexLabel');
const totalCountLabel = document.getElementById('totalCountLabel');
const lightboxCaption = document.getElementById('lightboxCaption');

const favoriteBtn = document.getElementById('favoriteBtn');
const playBtn = document.getElementById('playBtn');
const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomInBtn = document.getElementById('zoomInBtn');
const resetZoomBtn = document.getElementById('resetZoomBtn');
const zoomLevel = document.getElementById('zoomLevel');

const renameBtn = document.getElementById('renameBtn');
const lightboxRenameBox = document.getElementById('lightboxRenameBox');
const lightboxRenameInput = document.getElementById('lightboxRenameInput');
const saveRenameBtn = document.getElementById('saveRenameBtn');
const cancelRenameBtn = document.getElementById('cancelRenameBtn');

const toastContainer = document.getElementById('toastContainer');
const confirmModal = document.getElementById('confirmModal');
const confirmTitle = document.getElementById('confirmTitle');
const confirmText = document.getElementById('confirmText');
const confirmOk = document.getElementById('confirmOk');
const confirmCancel = document.getElementById('confirmCancel');

const importZipBtn = document.getElementById('importZipBtn');
const exportZipBtn = document.getElementById('exportZipBtn');
const importZipInput = document.getElementById('importZipInput');
const zipProgressModal = document.getElementById('zipProgressModal');
const zipModalIcon = document.getElementById('zipModalIcon');
const zipModalTitle = document.getElementById('zipModalTitle');
const zipModalText = document.getElementById('zipModalText');
const zipProgressFill = document.getElementById('zipProgressFill');
const zipProgressLabel = document.getElementById('zipProgressLabel');

// ---------- Toast ----------
function showToast(msg, type = 'info', icon = null) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const iconMap = { success: 'fa-circle-check', error: 'fa-circle-xmark', info: 'fa-circle-info' };
    toast.innerHTML = `<i class="fa-solid ${icon || iconMap[type]}"></i><span>${msg}</span>`;
    toastContainer.appendChild(toast);
    setTimeout(() => {
        toast.classList.add('removing');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// ---------- Confirm Modal ----------
function showConfirm(title, text, onConfirm) {
    confirmTitle.textContent = title;
    confirmText.textContent = text;
    confirmModal.classList.add('active');
    const handler = () => {
        confirmModal.classList.remove('active');
        confirmOk.removeEventListener('click', handler);
        onConfirm();
    };
    confirmOk.addEventListener('click', handler);
}
confirmCancel.addEventListener('click', () => confirmModal.classList.remove('active'));
confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) confirmModal.classList.remove('active');
});

// ---------- File Upload ----------
browseBtn.addEventListener('click', () => imageInput.click());
uploadZone.addEventListener('click', (e) => {
    if (e.target === uploadZone || e.target.closest('.upload-content')) {
        if (!e.target.closest('button')) imageInput.click();
    }
});

['dragenter', 'dragover'].forEach(evt => {
    uploadZone.addEventListener(evt, (e) => {
        e.preventDefault();
        uploadZone.classList.add('dragover');
    });
});
['dragleave', 'drop'].forEach(evt => {
    uploadZone.addEventListener(evt, (e) => {
        e.preventDefault();
        uploadZone.classList.remove('dragover');
    });
});
uploadZone.addEventListener('drop', (e) => {
    const files = e.dataTransfer.files;
    handleFiles(files);
});

imageInput.addEventListener('change', (e) => handleFiles(e.target.files));

async function handleFiles(files) {
    if (!files.length) return;
    let added = 0;
    for (const file of files) {
        if (!file.type.startsWith('image/')) {
            showToast(`"${file.name}" bukan gambar, dilewati.`, 'error');
            continue;
        }
        try {
            const base64 = await fileToBase64(file);
            await saveToDB({
                src: base64,
                name: file.name,
                size: file.size,
                type: file.type,
                createdAt: Date.now(),
                favorite: false
            });
            added++;
        } catch (err) {
            showToast(`Gagal upload ${file.name}`, 'error');
        }
    }
    if (added > 0) {
        showToast(`${added} foto berhasil ditambahkan!`, 'success');
        await loadStoredImages();
    }
    imageInput.value = '';
}

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// ---------- DB Operations ----------
function saveToDB(item) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.add(item);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

function updateInDB(item) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(item);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

function deleteFromDB(id) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
}

function clearAllFromDB() {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
}

function getAllFromDB() {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

// ---------- Render ----------
async function loadStoredImages() {
    const items = await getAllFromDB();
    galleryData = items;
    applyFilters();
    updateStats();
}

function applyFilters() {
    filteredData = [...galleryData];

    // Search
    if (searchQuery) {
        const q = searchQuery.toLowerCase();
        filteredData = filteredData.filter(item =>
            item.name && item.name.toLowerCase().includes(q)
        );
    }

    // Favorites filter
    if (showFavoritesOnly) {
        filteredData = filteredData.filter(item => item.favorite === true);
    }

    // Sort
    switch (currentSort) {
        case 'newest':
            filteredData.sort((a, b) => b.createdAt - a.createdAt);
            break;
        case 'oldest':
            filteredData.sort((a, b) => a.createdAt - b.createdAt);
            break;
        case 'name-asc':
            filteredData.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
            break;
        case 'name-desc':
            filteredData.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
            break;
    }

    renderGallery();
}

function renderGallery() {
    galleryContainer.innerHTML = '';

    if (filteredData.length === 0) {
        emptyState.style.display = 'block';
        toolbar.style.display = galleryData.length === 0 ? 'none' : 'flex';
        if (galleryData.length === 0) emptyState.querySelector('h3').textContent = 'No photos yet';
        else emptyState.querySelector('h3').textContent = 'No results found';
        return;
    }

    emptyState.style.display = 'none';
    toolbar.style.display = 'flex';

    filteredData.forEach((item, idx) => {
        const card = createCard(item, idx);
        card.style.animationDelay = `${idx * 0.04}s`;
        galleryContainer.appendChild(card);
    });
}

function createCard(item, idx) {
    const card = document.createElement('div');
    card.className = 'image-card';
    card.dataset.id = item.id;

    const img = document.createElement('img');
    img.src = item.src;
    img.alt = item.name || 'Photo';
    img.loading = 'lazy';
    img.addEventListener('error', () => {
        img.style.background = 'linear-gradient(135deg, #444, #222)';
    });

    const overlay = document.createElement('div');
    overlay.className = 'card-overlay';
    overlay.innerHTML = `
        <div class="card-name">${escapeHtml(item.name || 'Untitled')}</div>
        <div class="card-meta">
            <span><i class="fa-solid fa-weight-hanging"></i> ${formatSize(item.size)}</span>
            <span><i class="fa-regular fa-clock"></i> ${formatDate(item.createdAt)}</span>
        </div>
    `;

    const favBtn = document.createElement('button');
    favBtn.className = `fav-btn ${item.favorite ? 'active' : ''}`;
    favBtn.innerHTML = item.favorite ? '<i class="fa-solid fa-heart"></i>' : '<i class="fa-regular fa-heart"></i>';
    favBtn.title = item.favorite ? 'Remove from Favorites' : 'Add to Favorites';
    favBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        item.favorite = !item.favorite;
        await updateInDB(item);
        favBtn.className = `fav-btn ${item.favorite ? 'active' : ''}`;
        favBtn.innerHTML = item.favorite ? '<i class="fa-solid fa-heart"></i>' : '<i class="fa-regular fa-heart"></i>';
        favBtn.title = item.favorite ? 'Remove from Favorites' : 'Add to Favorites';
        
        const origItem = galleryData.find(i => i.id === item.id);
        if (origItem) origItem.favorite = item.favorite;
        
        if (showFavoritesOnly) {
            applyFilters();
        }
        
        showToast(item.favorite ? 'Added to Favorites' : 'Removed from Favorites', 'success', 'fa-heart');
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'delete-btn';
    delBtn.innerHTML = '<i class="fa-solid fa-trash"></i>';
    delBtn.title = 'Delete';
    delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleDelete(item);
    });

    card.appendChild(img);
    card.appendChild(overlay);
    card.appendChild(favBtn);
    card.appendChild(delBtn);
    
    // Clicking anywhere on the card container (except buttons) opens the Lightbox
    card.addEventListener('click', () => openLightbox(idx));
    return card;
}

async function handleDelete(item) {
    showConfirm(
        'Delete this photo?',
        `"${item.name || 'Untitled'}" will be permanently removed.`,
        async () => {
            await deleteFromDB(item.id);
            galleryData = galleryData.filter(i => i.id !== item.id);
            applyFilters();
            updateStats();
            showToast('Photo deleted', 'success', 'fa-trash');
            if (lightbox.classList.contains('active') && filteredData.length > 0) {
                if (currentIndex >= filteredData.length) currentIndex = 0;
                updateLightbox();
            } else if (filteredData.length === 0) {
                closeLightbox();
            }
        }
    );
}

// ---------- Stats ----------
function updateStats() {
    totalCount.textContent = galleryData.length;
    const totalSize = galleryData.reduce((sum, i) => sum + (i.size || 0), 0);
    storageSize.textContent = formatSize(totalSize);
}

function formatSize(bytes) {
    if (!bytes) return '0 B';
    const k = 1024;
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatDate(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// ---------- Search & Sort ----------
searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    applyFilters();
});
sortSelect.addEventListener('change', (e) => {
    currentSort = e.target.value;
    applyFilters();
});

// ---------- Clear All ----------
clearAllBtn.addEventListener('click', () => {
    if (galleryData.length === 0) return;
    showConfirm(
        'Clear all photos?',
        `All ${galleryData.length} photos will be permanently deleted from your browser.`,
        async () => {
            await clearAllFromDB();
            galleryData = [];
            applyFilters();
            updateStats();
            showToast('All photos cleared', 'success', 'fa-broom');
        }
    );
});

// ---------- Lightbox ----------
function openLightbox(index) {
    currentIndex = index;
    updateLightbox();
    lightbox.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeLightbox() {
    lightbox.classList.remove('active');
    document.body.style.overflow = '';
    if (document.fullscreenElement) document.exitFullscreen();
    pauseSlideshow();
    resetZoomState();
    hideRenameInput();
}

function updateLightbox() {
    if (filteredData.length === 0) return closeLightbox();
    const item = filteredData[currentIndex];
    
    // Hide rename box and reset zoom state on slide change
    hideRenameInput();
    resetZoomState();
    
    lightboxImg.src = item.src;
    lightboxName.textContent = item.name || 'Untitled';
    currentIndexLabel.textContent = currentIndex + 1;
    totalCountLabel.textContent = filteredData.length;
    
    // Update favorite button state
    updateFavoriteBtnState(item.favorite === true);
    
    // Initial caption (will be enhanced with dimensions on load)
    lightboxCaption.innerHTML = `
        <i class="fa-solid fa-weight-hanging"></i> ${formatSize(item.size)} &nbsp;•&nbsp;
        <i class="fa-regular fa-calendar"></i> ${formatDate(item.createdAt)} &nbsp;•&nbsp;
        <i class="fa-solid fa-file-image"></i> ${(item.type || 'image').toUpperCase()}
    `;
}

function nextImage(manual = false) {
    if (filteredData.length === 0) return;
    if (manual && isSlideshowPlaying) {
        pauseSlideshow();
    }
    currentIndex = (currentIndex + 1) % filteredData.length;
    updateLightbox();
}

function prevImage(manual = false) {
    if (filteredData.length === 0) return;
    if (manual && isSlideshowPlaying) {
        pauseSlideshow();
    }
    currentIndex = (currentIndex - 1 + filteredData.length) % filteredData.length;
    updateLightbox();
}

// ---------- Zoom & Pan Implementation ----------
function resetZoomState() {
    zoomScale = 1.0;
    panX = 0;
    panY = 0;
    isDragging = false;
    updateZoomTransform(true);
}

function updateZoomTransform(animate = false) {
    if (animate) {
        lightboxImg.classList.add('zoom-anim');
        setTimeout(() => lightboxImg.classList.remove('zoom-anim'), 300);
    }
    lightboxImg.style.transform = `translate(${panX}px, ${panY}px) scale(${zoomScale})`;
    zoomLevel.textContent = `${Math.round(zoomScale * 100)}%`;
    
    if (zoomScale > 1.0) {
        lightboxImg.classList.add('zoomed');
    } else {
        lightboxImg.classList.remove('zoomed');
    }
}

zoomInBtn.addEventListener('click', () => {
    zoomScale = Math.min(zoomScale + 0.25, 5.0);
    updateZoomTransform(true);
});

zoomOutBtn.addEventListener('click', () => {
    zoomScale = Math.max(zoomScale - 0.25, 0.5);
    if (zoomScale <= 1.0) {
        panX = 0;
        panY = 0;
    }
    updateZoomTransform(true);
});

resetZoomBtn.addEventListener('click', () => {
    resetZoomState();
});

// Scroll Wheel Zoom
lightboxStage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const zoomIntensity = 0.1;
    const delta = e.deltaY < 0 ? 1 : -1;
    
    zoomScale = Math.min(Math.max(zoomScale + delta * zoomIntensity, 0.5), 5.0);
    if (zoomScale <= 1.0) {
        panX = 0;
        panY = 0;
    }
    updateZoomTransform(false);
}, { passive: false });

// Double Click Zoom
lightboxImg.addEventListener('dblclick', () => {
    if (zoomScale > 1.0) {
        resetZoomState();
    } else {
        zoomScale = 2.5;
        panX = 0;
        panY = 0;
        updateZoomTransform(true);
    }
});

// Drag to Pan Logic
function startDrag(clientX, clientY) {
    if (zoomScale <= 1.0) return;
    isDragging = true;
    startX = clientX - panX;
    startY = clientY - panY;
    lightboxImg.style.transition = 'none';
}

function moveDrag(clientX, clientY) {
    if (!isDragging) return;
    panX = clientX - startX;
    panY = clientY - startY;
    
    // Bounds check
    const stageWidth = lightboxStage.clientWidth;
    const stageHeight = lightboxStage.clientHeight;
    const imgWidth = lightboxImg.clientWidth * zoomScale;
    const imgHeight = lightboxImg.clientHeight * zoomScale;
    
    const maxPanX = Math.max(0, (imgWidth - stageWidth) / 2 + 100);
    const maxPanY = Math.max(0, (imgHeight - stageHeight) / 2 + 100);
    
    panX = Math.min(Math.max(panX, -maxPanX), maxPanX);
    panY = Math.min(Math.max(panY, -maxPanY), maxPanY);
    
    updateZoomTransform(false);
}

function endDrag() {
    isDragging = false;
}

lightboxImg.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return; // Left mouse click only
    e.preventDefault();
    startDrag(e.clientX, e.clientY);
});

window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    moveDrag(e.clientX, e.clientY);
});

window.addEventListener('mouseup', () => {
    endDrag();
});

// Touch Dragging/Panning
lightboxImg.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1 && zoomScale > 1.0) {
        e.preventDefault();
        const touch = e.touches[0];
        startDrag(touch.clientX, touch.clientY);
    }
}, { passive: false });

lightboxImg.addEventListener('touchmove', (e) => {
    if (isDragging && e.touches.length === 1) {
        e.preventDefault();
        const touch = e.touches[0];
        moveDrag(touch.clientX, touch.clientY);
    }
}, { passive: false });

lightboxImg.addEventListener('touchend', () => {
    endDrag();
});

// ---------- Image Resolution Loader ----------
lightboxImg.addEventListener('load', () => {
    if (filteredData.length === 0) return;
    const item = filteredData[currentIndex];
    const dims = `${lightboxImg.naturalWidth} × ${lightboxImg.naturalHeight} px`;
    lightboxCaption.innerHTML = `
        <i class="fa-solid fa-weight-hanging"></i> ${formatSize(item.size)} &nbsp;•&nbsp;
        <i class="fa-regular fa-calendar"></i> ${formatDate(item.createdAt)} &nbsp;•&nbsp;
        <i class="fa-solid fa-file-image"></i> ${(item.type || 'image').toUpperCase()} &nbsp;•&nbsp;
        <i class="fa-solid fa-maximize"></i> ${dims}
    `;
});

// ---------- Favorite Toggle (Lightbox) ----------
favoriteBtn.addEventListener('click', async () => {
    const item = filteredData[currentIndex];
    if (!item) return;
    
    item.favorite = !item.favorite;
    await updateInDB(item);
    
    updateFavoriteBtnState(item.favorite);
    
    // Sync with memory list
    const origItem = galleryData.find(i => i.id === item.id);
    if (origItem) origItem.favorite = item.favorite;
    
    applyFilters();
    showToast(item.favorite ? 'Added to Favorites' : 'Removed from Favorites', 'success', 'fa-heart');
});

function updateFavoriteBtnState(isFav) {
    if (isFav) {
        favoriteBtn.classList.add('active');
        favoriteBtn.innerHTML = '<i class="fa-solid fa-heart"></i>';
        favoriteBtn.title = 'Remove from Favorites';
    } else {
        favoriteBtn.classList.remove('active');
        favoriteBtn.innerHTML = '<i class="fa-regular fa-heart"></i>';
        favoriteBtn.title = 'Add to Favorites';
    }
}

// ---------- Rename Feature ----------
renameBtn.addEventListener('click', () => {
    const item = filteredData[currentIndex];
    if (!item) return;
    
    lightboxName.style.display = 'none';
    renameBtn.style.display = 'none';
    lightboxRenameBox.style.display = 'flex';
    lightboxRenameInput.value = item.name || 'Untitled';
    lightboxRenameInput.focus();
    lightboxRenameInput.select();
    
    if (isSlideshowPlaying) {
        pauseSlideshow();
    }
});

function hideRenameInput() {
    lightboxName.style.display = '';
    renameBtn.style.display = '';
    lightboxRenameBox.style.display = 'none';
}

cancelRenameBtn.addEventListener('click', hideRenameInput);

async function saveRename() {
    const item = filteredData[currentIndex];
    if (!item) return;
    
    const newName = lightboxRenameInput.value.trim();
    if (!newName) {
        showToast('Name cannot be empty', 'error');
        return;
    }
    
    item.name = newName;
    await updateInDB(item);
    
    const origItem = galleryData.find(i => i.id === item.id);
    if (origItem) origItem.name = newName;
    
    lightboxName.textContent = newName;
    hideRenameInput();
    applyFilters();
    showToast('Photo renamed successfully', 'success', 'fa-pen');
}

saveRenameBtn.addEventListener('click', saveRename);
lightboxRenameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        saveRename();
    } else if (e.key === 'Escape') {
        e.stopPropagation();
        hideRenameInput();
    }
});

// ---------- Slideshow Autoplay ----------
playBtn.addEventListener('click', () => {
    if (isSlideshowPlaying) {
        pauseSlideshow();
    } else {
        startSlideshow();
    }
});

function startSlideshow() {
    if (filteredData.length === 0) return;
    isSlideshowPlaying = true;
    playBtn.classList.add('playing');
    playBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
    playBtn.title = 'Pause Slideshow';
    
    slideshowInterval = setInterval(() => {
        nextImage();
    }, 3000);
    
    showToast('Slideshow started', 'info', 'fa-play');
}

function pauseSlideshow() {
    isSlideshowPlaying = false;
    playBtn.classList.remove('playing');
    playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
    playBtn.title = 'Play Slideshow';
    
    if (slideshowInterval) {
        clearInterval(slideshowInterval);
        slideshowInterval = null;
    }
}

// ---------- Toolbar Favorite Filter ----------
filterFavBtn.addEventListener('click', () => {
    showFavoritesOnly = !showFavoritesOnly;
    if (showFavoritesOnly) {
        filterFavBtn.classList.add('active');
        filterFavBtn.innerHTML = '<i class="fa-solid fa-heart"></i> Favorites Only';
    } else {
        filterFavBtn.classList.remove('active');
        filterFavBtn.innerHTML = '<i class="fa-regular fa-heart"></i> Favorites Only';
    }
    applyFilters();
});

// ---------- Rest of Event Listeners ----------
closeBtn.addEventListener('click', closeLightbox);
nextBtn.addEventListener('click', () => nextImage(true));
prevBtn.addEventListener('click', () => prevImage(true));
lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox || e.target === lightboxStage) closeLightbox();
});

// Lightbox delete
deleteLbBtn.addEventListener('click', () => {
    if (filteredData.length === 0) return;
    handleDelete(filteredData[currentIndex]);
});

// Download
downloadBtn.addEventListener('click', () => {
    const item = filteredData[currentIndex];
    if (!item) return;
    const a = document.createElement('a');
    a.href = item.src;
    a.download = item.name || `photo-${item.id}`;
    a.click();
    showToast('Download started', 'success', 'fa-download');
});

// Fullscreen
fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
        lightbox.requestFullscreen();
    } else {
        document.exitFullscreen();
    }
});

// Keyboard Navigation
window.addEventListener('keydown', (e) => {
    if (!lightbox.classList.contains('active')) return;
    
    if (document.activeElement === lightboxRenameInput) {
        return;
    }
    
    switch (e.key) {
        case 'ArrowRight': nextImage(true); break;
        case 'ArrowLeft': prevImage(true); break;
        case 'Escape':
            if (confirmModal.classList.contains('active')) {
                confirmModal.classList.remove('active');
            } else if (lightboxRenameBox.style.display === 'flex') {
                hideRenameInput();
            } else {
                closeLightbox();
            }
            break;
        case 'Delete': deleteLbBtn.click(); break;
    }
});

// Touch swipe gestures
let touchStartX = 0, touchStartY = 0, touchEndX = 0, touchEndY = 0;
lightboxStage.addEventListener('touchstart', (e) => {
    if (zoomScale > 1.0) return;
    touchStartX = e.changedTouches[0].screenX;
    touchStartY = e.changedTouches[0].screenY;
}, { passive: true });

lightboxStage.addEventListener('touchend', (e) => {
    if (zoomScale > 1.0) return;
    touchEndX = e.changedTouches[0].screenX;
    touchEndY = e.changedTouches[0].screenY;
    handleSwipe();
}, { passive: true });

function handleSwipe() {
    const threshold = 50;
    const dx = touchEndX - touchStartX;
    const dy = touchEndY - touchStartY;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > threshold) {
        if (dx < 0) nextImage(true);
        else prevImage(true);
    }
}


// ---------- ZIP Progress Modal Helpers ----------
function showZipModal({ title, text, progress = 0, iconClass = '' }) {
    zipModalTitle.textContent = title;
    zipModalText.textContent = text;
    zipModalIcon.className = `zip-modal-icon ${iconClass}`;
    zipModalIcon.innerHTML = iconClass === 'success'
        ? '<i class="fa-solid fa-circle-check"></i>'
        : iconClass === 'error'
            ? '<i class="fa-solid fa-circle-xmark"></i>'
            : '<i class="fa-solid fa-box-archive fa-spin"></i>';
    setZipProgress(progress);
    zipProgressModal.classList.add('active');
}

function setZipProgress(pct) {
    const clamped = Math.min(Math.max(pct, 0), 100);
    zipProgressFill.style.width = `${clamped}%`;
    zipProgressLabel.textContent = `${Math.round(clamped)}%`;
}

function closeZipModal() {
    zipProgressModal.classList.remove('active');
}

// ---------- Export ZIP ----------
exportZipBtn.addEventListener('click', async () => {
    if (galleryData.length === 0) {
        showToast('No photos to export!', 'error', 'fa-box-archive');
        return;
    }

    showZipModal({
        title: 'Exporting Gallery…',
        text: `Packing ${galleryData.length} photo${galleryData.length > 1 ? 's' : ''} into ZIP`,
        progress: 0
    });

    try {
        const zip = new JSZip();
        const folder = zip.folder('galaxy-gallery');

        for (let i = 0; i < galleryData.length; i++) {
            const item = galleryData[i];
            // Convert base64 data URL to binary blob
            const base64Data = item.src.split(',')[1];
            const mimeType = item.src.split(';')[0].split(':')[1] || 'image/jpeg';
            const ext = mimeType.split('/')[1] || 'jpg';

            // Use the file name; fall back to an index-based name
            let fileName = item.name || `photo-${i + 1}.${ext}`;
            // Ensure extension is present
            if (!fileName.includes('.')) fileName += `.${ext}`;

            folder.file(fileName, base64Data, { base64: true });

            setZipProgress(((i + 1) / galleryData.length) * 90);
            // Yield to keep UI responsive
            await new Promise(r => setTimeout(r, 0));
        }

        zipModalTitle.textContent = 'Generating ZIP file…';
        setZipProgress(92);

        const blob = await zip.generateAsync(
            { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
            (meta) => setZipProgress(92 + meta.percent * 0.08)
        );

        setZipProgress(100);

        // Trigger download
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const date = new Date().toISOString().slice(0, 10);
        a.download = `galaxy-gallery-${date}.zip`;
        a.href = url;
        a.click();
        URL.revokeObjectURL(url);

        showZipModal({
            title: 'Export Complete!',
            text: `${galleryData.length} photo${galleryData.length > 1 ? 's' : ''} saved as ZIP.`,
            progress: 100,
            iconClass: 'success'
        });

        setTimeout(closeZipModal, 2500);
    } catch (err) {
        showZipModal({
            title: 'Export Failed',
            text: err.message || 'An unexpected error occurred.',
            progress: 0,
            iconClass: 'error'
        });
        setTimeout(closeZipModal, 3000);
        console.error(err);
    }
});

// ---------- Import ZIP ----------
importZipBtn.addEventListener('click', () => importZipInput.click());

importZipInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    importZipInput.value = '';

    showZipModal({
        title: 'Reading ZIP…',
        text: `Opening ${file.name}`,
        progress: 5
    });

    try {
        const arrayBuffer = await file.arrayBuffer();
        setZipProgress(15);

        const zip = await JSZip.loadAsync(arrayBuffer);
        const imageExts = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg', 'avif'];

        // Filter only image files (skip folders and non-images)
        const imageFiles = [];
        zip.forEach((relativePath, zipEntry) => {
            if (zipEntry.dir) return;
            const ext = relativePath.split('.').pop().toLowerCase();
            if (imageExts.includes(ext)) {
                imageFiles.push({ path: relativePath, entry: zipEntry });
            }
        });

        if (imageFiles.length === 0) {
            showZipModal({
                title: 'No Images Found',
                text: 'The ZIP file contains no supported image files (JPG, PNG, WEBP, GIF…).',
                progress: 0,
                iconClass: 'error'
            });
            setTimeout(closeZipModal, 3000);
            return;
        }

        zipModalText.textContent = `Found ${imageFiles.length} image${imageFiles.length > 1 ? 's' : ''}. Importing…`;

        let added = 0;
        for (let i = 0; i < imageFiles.length; i++) {
            const { path, entry } = imageFiles[i];
            try {
                const blob = await entry.async('blob');
                const ext = path.split('.').pop().toLowerCase();
                const mimeType = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
                    : ext === 'png' ? 'image/png'
                        : ext === 'gif' ? 'image/gif'
                            : ext === 'webp' ? 'image/webp'
                                : ext === 'svg' ? 'image/svg+xml'
                                    : `image/${ext}`;

                const typedBlob = new Blob([blob], { type: mimeType });

                // Convert blob to base64 data URL
                const base64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = e => resolve(e.target.result);
                    reader.onerror = reject;
                    reader.readAsDataURL(typedBlob);
                });

                const fileName = path.split('/').pop(); // strip folder prefix
                await saveToDB({
                    src: base64,
                    name: fileName,
                    size: blob.size,
                    type: mimeType,
                    createdAt: Date.now(),
                    favorite: false
                });

                added++;
            } catch (fileErr) {
                console.warn(`Skipping ${path}:`, fileErr);
            }

            setZipProgress(15 + ((i + 1) / imageFiles.length) * 85);
            await new Promise(r => setTimeout(r, 0));
        }

        await loadStoredImages();

        showZipModal({
            title: 'Import Complete!',
            text: `${added} photo${added > 1 ? 's' : ''} added to your gallery.`,
            progress: 100,
            iconClass: 'success'
        });

        showToast(`${added} photo${added > 1 ? 's' : ''} imported from ZIP!`, 'success', 'fa-file-zipper');
        setTimeout(closeZipModal, 2500);

    } catch (err) {
        showZipModal({
            title: 'Import Failed',
            text: err.message || 'Could not read the ZIP file.',
            progress: 0,
            iconClass: 'error'
        });
        setTimeout(closeZipModal, 3000);
        console.error(err);
    }
});

// ---------- Init ----------
(async () => {
    try {
        await initDB();
        await loadStoredImages();
        if (galleryData.length === 0) {
            showToast('Welcome! Upload your first photo to begin.', 'info', 'fa-hand-sparkles');
        }
    } catch (err) {
        showToast('Failed to initialize database', 'error');
        console.error(err);
    }
})();