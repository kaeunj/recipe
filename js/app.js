/* App — Main SPA Controller */

// Screens that show bottom navigation
const SCREENS_WITH_NAV = ['screen-home', 'screen-detail', 'screen-share', 'screen-mypage'];

// Screens that require authentication
const PROTECTED_SCREENS = [
  'screen-home', 'screen-detail', 'screen-create',
  'screen-edit', 'screen-share', 'screen-mypage'
];

const App = {
  currentScreen: 'screen-onboarding',
  currentTab: '1',
  screenHistory: [],

  // Initialize App
  async init() {
    console.log('App initialized');
    this.setupEventListeners();
    this.checkAuthState();

    // 기존 세션 확인 후 초기 화면 결정
    try {
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (session?.user) {
        Auth.currentUser = session.user;
        this.navigate('screen-home');
      } else {
        this.navigate('screen-onboarding');
      }
    } catch (e) {
      this.navigate('screen-onboarding');
    }
  },

  // Setup Event Listeners
  setupEventListeners() {
    // Bottom Navigation
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(item => {
      item.addEventListener('click', () => {
        const screenId = item.dataset.screen;
        const tabId = item.dataset.tab || '1';
        if (!screenId) return;
        this.currentTab = tabId;
        this.navigate(screenId, tabId);
      });
    });

    // Header Profile Icon — 로그인 상태에 따라 마이페이지 or 로그인 화면으로 이동
    const btnHeaderProfile = document.getElementById('btn-header-profile');
    if (btnHeaderProfile) {
      btnHeaderProfile.addEventListener('click', () => {
        if (Auth.isLoggedIn()) {
          this.navigate('screen-mypage');
        } else {
          this.navigate('screen-login');
        }
      });
    }

    // Back Button (Will be used in screens)
    document.addEventListener('click', (e) => {
      if (e.target.closest('.btn-back')) {
        this.goBack();
      }
    });

    // Modal Overlay Click (Close on overlay click)
    const modalDelete = document.getElementById('modal-delete');
    if (modalDelete) {
      modalDelete.addEventListener('click', (e) => {
        // Close modal only if clicking the overlay itself, not the sheet
        if (e.target === modalDelete) {
          this.closeDeleteModal();
        }
      });
    }

    // Share Modal Overlay Click
    const modalShare = document.getElementById('modal-share');
    if (modalShare) {
      modalShare.addEventListener('click', (e) => {
        // Close modal only if clicking the overlay itself, not the sheet
        if (e.target === modalShare) {
          this.closeShareModal();
        }
      });
    }

    // My Info Modal Overlay Click
    const modalMyinfo = document.getElementById('modal-myinfo');
    if (modalMyinfo) {
      modalMyinfo.addEventListener('click', (e) => {
        if (e.target === modalMyinfo) this.closeMyInfoModal();
      });
    }

    // App Guide Modal Overlay Click
    const modalAppguide = document.getElementById('modal-appguide');
    if (modalAppguide) {
      modalAppguide.addEventListener('click', (e) => {
        if (e.target === modalAppguide) this.closeAppGuideModal();
      });
    }

    // Recipe grid — event delegation for card clicks and like buttons
    // Attached once here so re-renders (filter, search) don't lose click events
    const recipeGrid = document.getElementById('recipe-grid');
    if (recipeGrid) {
      recipeGrid.addEventListener('click', (e) => {
        const likeBtn = e.target.closest('.recipe-card-like');
        if (likeBtn) {
          e.stopPropagation();
          likeBtn.textContent = likeBtn.textContent.trim() === '♡' ? '♥' : '♡';
          return;
        }
        const card = e.target.closest('.recipe-card');
        if (card) {
          window.currentDetailRecipeId = card.dataset.recipeId;
          this.navigate('screen-detail');
        }
      });
    }

    // Search input (home screen) — attached once, reads current chip state on each input
    const searchInput = document.getElementById('search-input');
    if (searchInput) {
      let searchTimeout;
      searchInput.addEventListener('input', async (e) => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(async () => {
          const query = e.target.value.trim();
          const activeChip = document.querySelector('.chip.chip-active');
          const categoryMap = {
            all: 'all', korean: '한식', western: '양식',
            dessert: '디저트', simple: '간단요리'
          };
          const filter = categoryMap[activeChip?.dataset.filter] || 'all';
          const { data: recipes, error } = await Recipe.getMyRecipes(filter, query);
          if (error) {
            console.error('Search error:', error);
            this.showToast('레시피를 불러올 수 없습니다');
            return;
          }
          this._updateRecipeGrid(recipes);
        }, 300);
      });
    }

    // Filter chips (home screen) — attached once, triggers Supabase query with current search value
    document.querySelectorAll('.chip').forEach(chip => {
      chip.addEventListener('click', async () => {
        document.querySelectorAll('.chip').forEach(c => c.classList.remove('chip-active'));
        chip.classList.add('chip-active');
        const categoryMap = {
          all: 'all', korean: '한식', western: '양식',
          dessert: '디저트', simple: '간단요리'
        };
        const filter = categoryMap[chip.dataset.filter] || 'all';
        const query = document.getElementById('search-input')?.value.trim() || '';
        const grid = document.getElementById('recipe-grid');
        if (grid) grid.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';
        const { data: recipes, error } = await Recipe.getMyRecipes(filter, query);
        if (error) {
          console.error('Filter error:', error);
          this.showToast('레시피를 불러올 수 없습니다');
          return;
        }
        this._updateRecipeGrid(recipes);
      });
    });

    // Login Form Submit
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        this.handleLoginSubmit();
      });
    }

    // Signup Form Submit
    const signupForm = document.getElementById('signup-form');
    if (signupForm) {
      signupForm.addEventListener('submit', (e) => {
        e.preventDefault();
        this.handleSignupSubmit();
      });
    }
  },

  // Handle Login Form Submit
  async handleLoginSubmit() {
    const form = document.getElementById('login-form');
    const email = form.querySelector('input[name="email"]').value.trim();
    const password = form.querySelector('input[name="password"]').value;

    if (!email || !password) {
      this.showToast('이메일과 비밀번호를 입력해주세요');
      return;
    }

    const submitBtn = form.querySelector('[type="submit"]') || form.querySelector('.btn-primary');
    if (submitBtn) submitBtn.disabled = true;

    const { error } = await Auth.signIn(email, password);

    if (submitBtn) submitBtn.disabled = false;

    if (error) {
      this.showToast('이메일 또는 비밀번호가 올바르지 않습니다');
      return;
    }

    this.showToast('로그인되었습니다');
    this.navigate('screen-home');
  },

  // Handle Signup Form Submit
  async handleSignupSubmit() {
    const form = document.getElementById('signup-form');
    const name = form.querySelector('input[name="name"]').value.trim();
    const email = form.querySelector('input[name="email"]').value.trim();
    const password = form.querySelector('input[name="password"]').value;

    if (!name || !email || !password) {
      this.showToast('모든 항목을 입력해주세요');
      return;
    }

    if (password.length < 8) {
      this.showToast('비밀번호는 8자 이상이어야 합니다');
      return;
    }

    const submitBtn = form.querySelector('[type="submit"]') || form.querySelector('.btn-primary');
    if (submitBtn) submitBtn.disabled = true;

    const { error } = await Auth.signUp(name, email, password);

    if (submitBtn) submitBtn.disabled = false;

    if (error) {
      this.showToast('회원가입에 실패했습니다. 다시 시도해주세요');
      return;
    }

    this.showToast('가입 확인 이메일을 보냈습니다. 이메일을 확인해주세요');
    this.navigate('screen-login');
  },

  // Navigate to Screen
  // tabId: 탭 클릭 시 명시적으로 전달 — screenTabMap 덮어쓰기 방지
  navigate(screenId, tabId = null) {
    // Auth guard: redirect to login if accessing a protected screen without a session
    if (PROTECTED_SCREENS.includes(screenId) && !Auth.isLoggedIn()) {
      this.showToast('로그인이 필요한 서비스입니다');
      screenId = 'screen-login';
      tabId = null;
    }

    // 탭 클릭 시 전달된 tabId 우선 사용, 없으면 screenTabMap 기본값
    const screenTabMap = {
      'screen-home': '2',
      'screen-detail': '2',
      'screen-share': '2',
      'screen-create': '3',
      'screen-mypage': '4'
    };
    if (tabId) {
      this.currentTab = tabId;
    } else if (screenTabMap[screenId]) {
      this.currentTab = screenTabMap[screenId];
    }

    // Check if we're staying on the same screen (important for tabs with same screen)
    const isSameScreen = this.currentScreen === screenId;

    if (!isSameScreen) {
      // Add current screen to history before changing
      this.screenHistory.push(this.currentScreen);

      // Hide current screen
      const currentScreen = document.getElementById(this.currentScreen);
      if (currentScreen) {
        currentScreen.classList.remove('is-active');
      }

      // Show new screen
      const newScreen = document.getElementById(screenId);
      if (newScreen) {
        newScreen.classList.add('is-active');
        this.currentScreen = screenId;
        this.updateBottomNav(screenId);
      }
    }

    // Always update active tab (even if screen is the same)
    this.setActiveTab(screenId);

    // Only render screen content if it's a new screen
    if (!isSameScreen && document.getElementById(screenId)) {

      // Render screen-specific content
      if (screenId === 'screen-home') {
        this.renderHomeScreen();
      } else if (screenId === 'screen-detail') {
        this.renderDetailScreen();
      } else if (screenId === 'screen-share') {
        this.renderShareScreen();
      } else if (screenId === 'screen-create') {
        this.setupCreateScreen();
      } else if (screenId === 'screen-edit') {
        this.setupEditScreen();
      } else if (screenId === 'screen-mypage') {
        this.renderMypageScreen();
      }

      console.log('Navigated to:', screenId);
    } else if (isSameScreen && screenId === 'screen-home' && tabId) {
      // 홈 화면에서 탭 재클릭 시 목록 새로고침
      this.renderHomeScreen();
    }
  },

  // Render Detail Screen
  async renderDetailScreen() {
    const recipeId = window.currentDetailRecipeId;
    if (!recipeId) {
      this.navigate('screen-home');
      return;
    }

    const { data: recipe, error } = await Recipe.getRecipe(recipeId);
    if (error || !recipe) {
      this.showToast('레시피를 찾을 수 없습니다');
      this.navigate('screen-home');
      return;
    }

    // Update hero image
    const heroImage = document.getElementById('detail-hero-image');
    if (heroImage) {
      heroImage.src = recipe.imageUrl || 'assets/images/Hero Image Section.jpg';
      heroImage.alt = recipe.title;
    }

    // Update category chips
    const categoryChips = document.getElementById('detail-category-chips');
    if (categoryChips) {
      categoryChips.innerHTML = recipe.category
        ? `<div class="detail-category-chip">${recipe.category}</div>`
        : '';
    }

    // Update title
    const title = document.getElementById('detail-title');
    if (title) {
      title.textContent = recipe.title;
    }

    // Update meta (date and cook time)
    const meta = document.getElementById('detail-meta');
    if (meta) {
      const createdDate = new Date(recipe.createdAt).toLocaleDateString('ko-KR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).replace(/\./g, '');
      meta.textContent = recipe.cookTime ? `${createdDate} · ${recipe.cookTime}` : createdDate;
    }

    // Update ingredients
    const ingredientsContainer = document.getElementById('detail-ingredients');
    if (ingredientsContainer) {
      const ingredientsList = recipe.ingredients
        ? recipe.ingredients.split(',').map(s => s.trim()).filter(Boolean)
        : [];
      if (ingredientsList.length > 0) {
        ingredientsContainer.innerHTML = ingredientsList
          .map(ingredient => {
            const parts = ingredient.split(/\s+/);
            const name = parts.length > 1 ? parts.slice(0, -1).join(' ') : ingredient;
            const amount = parts.length > 1 ? parts[parts.length - 1] : '';
            return `
              <div class="detail-ingredient-item">
                <input type="checkbox" class="detail-ingredient-checkbox" />
                <span class="detail-ingredient-text">${name}</span>
                <span class="detail-ingredient-amount">${amount}</span>
              </div>
            `;
          })
          .join('');
      } else {
        ingredientsContainer.innerHTML = '<p class="detail-empty-text">등록된 재료가 없습니다</p>';
      }
    }

    // Update steps
    const stepsContainer = document.getElementById('detail-steps');
    if (stepsContainer) {
      stepsContainer.innerHTML = recipe.steps
        .map((step, index) => `
          <div class="detail-step-card">
            <div class="detail-step-number">${index + 1}</div>
            <div class="detail-step-content">${step}</div>
          </div>
        `)
        .join('');
    }

    // Update tip/memo
    const tipCard = document.getElementById('detail-tip-card');
    if (tipCard) {
      if (recipe.memo) {
        tipCard.innerHTML = `
          <div class="detail-tip-header">
            <svg class="detail-tip-icon" width="15" height="20" viewBox="0 0 15 20" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M7.5 20C6.95 20 6.47917 19.8042 6.0875 19.4125C5.69583 19.0208 5.5 18.55 5.5 18H9.5C9.5 18.55 9.30417 19.0208 8.9125 19.4125C8.52083 19.8042 8.05 20 7.5 20ZM3.5 17V15H11.5V17H3.5ZM3.75 14C2.6 13.3167 1.6875 12.4 1.0125 11.25C0.3375 10.1 0 8.85 0 7.5C0 5.41667 0.729167 3.64583 2.1875 2.1875C3.64583 0.729167 5.41667 0 7.5 0C9.58333 0 11.3542 0.729167 12.8125 2.1875C14.2708 3.64583 15 5.41667 15 7.5C15 8.85 14.6625 10.1 13.9875 11.25C13.3125 12.4 12.4 13.3167 11.25 14H3.75ZM4.35 12H10.65C11.4 11.4667 11.9792 10.8083 12.3875 10.025C12.7958 9.24167 13 8.4 13 7.5C13 5.96667 12.4667 4.66667 11.4 3.6C10.3333 2.53333 9.03333 2 7.5 2C5.96667 2 4.66667 2.53333 3.6 3.6C2.53333 4.66667 2 5.96667 2 7.5C2 8.4 2.20417 9.24167 2.6125 10.025C3.02083 10.8083 3.6 11.4667 4.35 12Z" fill="#D97706"/>
            </svg>
            <strong>셰프의 팁</strong>
          </div>
          <div class="detail-tip-content">${recipe.memo}</div>
        `;
        tipCard.classList.remove('empty');
      } else {
        tipCard.innerHTML = '셰프의 팁이 없습니다.';
        tipCard.classList.add('empty');
      }
    }

    // Show/hide edit and delete controls based on ownership
    const currentUser = Auth.getUser();
    const isOwner = currentUser && recipe.userId === currentUser.id;
    const actionBar = document.querySelector('#screen-detail .detail-action-bar');
    const deleteSection = document.querySelector('#screen-detail .detail-delete-section');
    if (actionBar) actionBar.style.display = isOwner ? '' : 'none';
    if (deleteSection) deleteSection.style.display = isOwner ? '' : 'none';
  },

  // Render Home Screen
  async renderHomeScreen() {
    const grid = document.getElementById('recipe-grid');
    if (!grid) return;

    // Reset filter and search state when returning to home
    document.querySelectorAll('.chip').forEach(c => c.classList.remove('chip-active'));
    document.querySelector('.chip[data-filter="all"]')?.classList.add('chip-active');
    const searchInput = document.getElementById('search-input');
    if (searchInput) searchInput.value = '';

    // Show loading spinner while fetching
    grid.innerHTML = '<div class="loading-center"><div class="spinner"></div></div>';

    const { data: recipes, error } = await Recipe.getMyRecipes('all', '');

    if (error) {
      console.error('레시피 조회 실패:', error);
      this.showToast('레시피를 불러올 수 없습니다');
      grid.innerHTML = `<div class="empty-state">
        <p class="empty-state-title">불러오기에 실패했습니다</p>
        <p class="empty-state-text">잠시 후 다시 시도해주세요</p>
      </div>`;
      return;
    }

    this._updateRecipeGrid(recipes);
  },

  // Update recipe grid content — called by renderHomeScreen, filter chips, and search
  _updateRecipeGrid(recipes) {
    const grid = document.getElementById('recipe-grid');
    if (!grid) return;
    grid.innerHTML = Recipe.renderList(recipes);
  },

  // Go Back
  goBack() {
    const prevScreen = this.screenHistory.pop() || 'screen-home';
    this.navigate(prevScreen);
  },

  // Update Bottom Navigation Visibility
  updateBottomNav(screenId) {
    const bottomNav = document.getElementById('bottom-nav');
    if (SCREENS_WITH_NAV.includes(screenId)) {
      bottomNav.removeAttribute('hidden');
    } else {
      bottomNav.setAttribute('hidden', '');
    }
  },

  // Set Active Tab
  setActiveTab(screenId) {
    const navItems = document.querySelectorAll('.nav-item');

    // Remove active class from all tabs
    navItems.forEach(item => {
      item.classList.remove('is-active');
    });

    // Special mapping for screens without direct nav
    const tabMapping = {
      'screen-detail': 'screen-home',
      'screen-share': 'screen-home'
    };

    const activeScreen = tabMapping[screenId] || screenId;
    const activeTab = this.currentTab || '1';

    // Find the tab that matches both screen and tab number
    let activeItem = null;
    navItems.forEach(item => {
      if (item.dataset.screen === activeScreen && item.dataset.tab === activeTab) {
        activeItem = item;
      }
    });

    // Activate the found tab
    if (activeItem) {
      activeItem.classList.add('is-active');
    }
  },

  // Check Authentication State
  checkAuthState() {
    Auth.onAuthChange((event, session) => {
      // INITIAL_SESSION은 init()의 getSession()으로 처리하므로 무시
      if (event === 'INITIAL_SESSION') return;

      if (session?.user) {
        // 로그인 완료: 공개 화면에 있으면 홈으로 이동
        const publicScreens = ['screen-onboarding', 'screen-login', 'screen-signup'];
        if (publicScreens.includes(this.currentScreen)) {
          this.navigate('screen-home');
        }
      } else {
        // 로그아웃: 보호 화면에 있으면 로그인 화면으로 이동
        if (PROTECTED_SCREENS.includes(this.currentScreen)) {
          this.screenHistory = [];
          this.navigate('screen-login');
        }
      }
    });
  },

  // Show Toast Message
  showToast(message, duration = 2000) {
    UI.showToast(message, duration);
  },

  // Open Delete Modal
  openDeleteModal(recipeId) {
    window.currentDeleteRecipeId = recipeId;
    UI.openDeleteModal(recipeId);
  },

  // Close Delete Modal
  closeDeleteModal() {
    window.currentDeleteRecipeId = null;
    UI.closeDeleteModal();
  },

  // Navigate to Edit Screen
  navigateToEdit() {
    if (window.currentDetailRecipeId) {
      this.navigate('screen-edit');
      // Reset modal callback
      window.editModalCallback = null;
    }
  },

  // Navigate to Share Screen
  navigateToShare() {
    if (window.currentDetailRecipeId) {
      this.navigate('screen-share');
    }
  },

  // Render Share Screen
  async renderShareScreen() {
    const recipeId = window.currentDetailRecipeId;
    if (!recipeId) {
      this.navigate('screen-home');
      return;
    }

    // 캐시에 있으면 바로 사용, 없으면 DB 조회
    let recipe = Recipe.getRecipeSync(recipeId).data;
    if (!recipe) {
      const { data, error } = await Recipe.getRecipe(recipeId);
      if (error || !data) {
        this.showToast('레시피를 찾을 수 없습니다.');
        this.navigate('screen-home');
        return;
      }
      recipe = data;
    }

    // 레시피 미리보기 카드 채우기
    const titleEl = document.getElementById('share-recipe-title');
    const descEl = document.getElementById('share-recipe-description');
    const imgEl = document.getElementById('share-recipe-image');

    if (titleEl) titleEl.textContent = recipe.title || '';
    if (descEl) descEl.textContent = recipe.description || '';
    if (imgEl) {
      imgEl.src = recipe.imageUrl || 'assets/images/Hero Image Section.jpg';
      imgEl.alt = recipe.title || '레시피 사진';
    }

    // 공유 URL 표시
    const shareUrl = Share.buildShareUrl(recipe);
    const urlTextEl = document.getElementById('share-url-text');
    if (urlTextEl) urlTextEl.textContent = shareUrl;

    // URL 복사 버튼 (공유 화면 상단 URL 박스)
    const copyBtn = document.getElementById('share-url-copy-btn');
    if (copyBtn) {
      const newBtn = copyBtn.cloneNode(true);
      copyBtn.parentNode.replaceChild(newBtn, copyBtn);
      newBtn.addEventListener('click', () => Share.copyLink(recipeId));
    }
  },

  // Setup Create Recipe Screen
  setupCreateScreen() {
    // 업로드 영역 전체를 cloneNode로 교체하여 중복 리스너 방지
    const imageUploadArea = document.getElementById('image-upload-area');
    if (imageUploadArea) {
      const newArea = imageUploadArea.cloneNode(true);
      imageUploadArea.parentNode.replaceChild(newArea, imageUploadArea);

      const newInput = newArea.querySelector('#image-input');
      const imagePreview = newArea.querySelector('#image-preview');

      if (newInput) {
        newInput.addEventListener('change', (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          if (!file.type.startsWith('image/')) {
            this.showToast('이미지 파일만 선택할 수 있습니다');
            return;
          }
          const reader = new FileReader();
          reader.onload = (event) => {
            if (imagePreview) {
              imagePreview.src = event.target.result;
              imagePreview.style.display = 'block';
            }
          };
          reader.readAsDataURL(file);
        });
      }

      // 업로드 영역 전체 클릭 → 파일 선택
      newArea.style.cursor = 'pointer';
      newArea.addEventListener('click', (e) => {
        if (!e.target.closest('.btn-upload')) newInput?.click();
      });
      newArea.querySelector('.btn-upload')?.addEventListener('click', (e) => {
        e.stopPropagation();
        newInput?.click();
      });
    }

    // Setup ingredients counter (중복 방지)
    const ingredientsInput = document.getElementById('recipe-ingredients');
    if (ingredientsInput && !ingredientsInput._counterBound) {
      ingredientsInput._counterBound = true;
      ingredientsInput.addEventListener('input', (e) => {
        const counter = document.getElementById('ingredients-count');
        if (counter) counter.textContent = e.target.value.length;
      });
    }
  },

  // Add Cooking Step
  addCookingStep() {
    const container = document.getElementById('steps-container');
    if (!container) return;

    const stepCount = container.querySelectorAll('.step-item').length + 1;
    const newStep = document.createElement('div');
    newStep.className = 'step-item';
    newStep.dataset.step = stepCount;
    newStep.innerHTML = `
      <div class="step-number step-number--empty">${stepCount}</div>
      <textarea class="form-textarea step-textarea" placeholder="단계를 설명해주세요."></textarea>
    `;

    container.appendChild(newStep);
    this.showToast(`${stepCount}단계가 추가되었습니다`);
  },

  // Handle Create Recipe
  async handleCreateRecipe() {
    const title = document.getElementById('recipe-title')?.value?.trim();
    const description = document.getElementById('recipe-description')?.value?.trim() || '';
    const category = document.getElementById('recipe-category')?.value || null;
    const ingredients = document.getElementById('recipe-ingredients')?.value?.trim();
    const memo = document.getElementById('recipe-memo')?.value?.trim();
    const steps = Array.from(document.querySelectorAll('.step-textarea'))
      .map(textarea => textarea.value.trim())
      .filter(text => text);
    const imageFile = document.getElementById('image-input')?.files?.[0] || null;

    if (!title) {
      this.showToast('레시피 제목을 입력해주세요');
      return;
    }
    if (!ingredients) {
      this.showToast('재료를 입력해주세요');
      return;
    }
    if (steps.length === 0) {
      this.showToast('조리 순서를 입력해주세요');
      return;
    }

    const saveBtn = document.querySelector('#screen-create .btn-save');
    if (saveBtn) saveBtn.disabled = true;

    const { error } = await Recipe.createRecipe(
      { title, description, category, ingredients, steps, memo },
      imageFile
    );

    if (saveBtn) saveBtn.disabled = false;

    if (error) {
      console.error('레시피 저장 실패:', error);
      this.showToast('레시피 저장에 실패했습니다');
      return;
    }

    UI.openSaveCompleteModal();
  },

  // Setup Edit Recipe Screen
  setupEditScreen() {
    const recipeId = window.currentDetailRecipeId;
    if (!recipeId) {
      this.navigate('screen-home');
      return;
    }

    // Load recipe data into edit form
    this.loadRecipeToEditForm(recipeId);

    // Setup image upload (중복 리스너 방지: cloneNode로 교체)
    const imageEditArea = document.getElementById('image-edit-area');
    if (imageEditArea) {
      const newArea = imageEditArea.cloneNode(true);
      imageEditArea.parentNode.replaceChild(newArea, imageEditArea);

      const newInput = newArea.querySelector('#image-input-edit');
      const imagePreview = newArea.querySelector('#image-edit-preview');

      if (newInput) {
        newInput.addEventListener('change', (e) => {
          const file = e.target.files?.[0];
          if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
              if (imagePreview) {
                imagePreview.src = event.target?.result;
                imagePreview.style.display = 'block';
              }
            };
            reader.readAsDataURL(file);
          }
        });
      }

      newArea.addEventListener('click', () => {
        newInput?.click();
      });
    }
  },

  // Load Recipe Data to Edit Form
  async loadRecipeToEditForm(recipeId) {
    const { data: recipe, error } = await Recipe.getRecipe(recipeId);
    if (error || !recipe) {
      this.showToast('레시피를 불러올 수 없습니다');
      this.navigate('screen-home');
      return;
    }

    // Load image
    const imagePreview = document.getElementById('image-edit-preview');
    if (imagePreview) {
      imagePreview.src = recipe.imageUrl || '';
      if (recipe.imageUrl) {
        imagePreview.style.display = 'block';
      }
    }

    // Load title
    const titleInput = document.getElementById('edit-recipe-title');
    if (titleInput) {
      titleInput.value = recipe.title || '';
    }

    // Load ingredients
    const ingredientsContainer = document.getElementById('ingredients-container');
    if (ingredientsContainer) {
      ingredientsContainer.innerHTML = '';
      if (recipe.ingredients_list && Array.isArray(recipe.ingredients_list)) {
        recipe.ingredients_list.forEach(ingredient => {
          this.addIngredientRow(ingredient.name || '', ingredient.amount || '');
        });
      } else if (recipe.ingredients && typeof recipe.ingredients === 'string') {
        // Parse ingredients string: "재료1 분량, 재료2 분량, ..."
        const ingredientsList = recipe.ingredients.split(',').map(s => s.trim());
        ingredientsList.forEach(item => {
          // Try to split by space to separate name and amount
          const parts = item.trim().split(/\s+(?=[0-9])/);
          const name = parts[0] || '';
          const amount = parts.slice(1).join(' ') || '';
          this.addIngredientRow(name, amount);
        });
      } else {
        // Fallback: add one empty row
        this.addIngredientRow('', '');
      }
    }

    // Load cooking steps
    const stepsContainer = document.getElementById('steps-edit-container');
    if (stepsContainer) {
      stepsContainer.innerHTML = '';
      if (recipe.steps && Array.isArray(recipe.steps)) {
        recipe.steps.forEach((step, index) => {
          this.addEditStep(step, index + 1);
        });
      } else {
        // Fallback: add one empty step
        this.addEditStep('', 1);
      }
    }

    // Load memo
    const memoInput = document.getElementById('edit-recipe-memo');
    if (memoInput) {
      memoInput.value = recipe.memo || '';
    }
  },

  // Add Ingredient Row
  addIngredientRow(name = '', amount = '') {
    const container = document.getElementById('ingredients-container');
    if (!container) return;

    const row = document.createElement('div');
    row.className = 'ingredient-row';
    row.innerHTML = `
      <input type="text" class="form-input ingredient-name-input" placeholder="재료명" value="${name}" />
      <input type="text" class="form-input ingredient-amount-input" placeholder="분량" value="${amount}" />
      <button type="button" class="btn-remove-ingredient" onclick="this.closest('.ingredient-row').remove()">×</button>
    `;

    container.appendChild(row);
  },

  // Add Edit Step
  addEditStep(stepText = '', stepNumber = null) {
    const container = document.getElementById('steps-edit-container');
    if (!container) return;

    if (!stepNumber) {
      stepNumber = container.querySelectorAll('.step-edit-item').length + 1;
    }

    const step = document.createElement('div');
    step.className = 'step-edit-item';
    step.innerHTML = `
      <div class="step-edit-badge">Step ${stepNumber}</div>
      <div class="step-edit-textarea-wrapper">
        <textarea class="form-textarea step-edit-textarea" placeholder="단계를 설명해주세요.">${stepText}</textarea>
        <button type="button" class="btn-remove-step" onclick="this.closest('.step-edit-item').remove()">×</button>
      </div>
    `;

    container.appendChild(step);
  },

  // Handle Edit Recipe
  async handleEditRecipe() {
    const title = document.getElementById('edit-recipe-title')?.value;
    const memoInput = document.getElementById('edit-recipe-memo');
    const memo = memoInput?.value;

    // Get ingredients
    const ingredientInputs = document.querySelectorAll('.ingredient-row');
    const ingredients = Array.from(ingredientInputs)
      .map(row => {
        const name = row.querySelector('.ingredient-name-input')?.value || '';
        const amount = row.querySelector('.ingredient-amount-input')?.value || '';
        return { name, amount };
      })
      .filter(ing => ing.name && ing.name.trim());

    // Get steps
    const steps = Array.from(document.querySelectorAll('.step-edit-textarea'))
      .map(textarea => textarea.value)
      .filter(text => text.trim());

    // Validation
    if (!title || !title.trim()) {
      this.showToast('레시피 제목을 입력해주세요');
      return;
    }

    if (ingredients.length === 0) {
      this.showToast('재료를 입력해주세요');
      return;
    }

    if (steps.length === 0) {
      this.showToast('조리 순서를 입력해주세요');
      return;
    }

    const recipeId = window.currentDetailRecipeId;
    if (!recipeId) {
      this.showToast('수정할 레시피를 찾을 수 없습니다');
      return;
    }

    const imageFile = document.getElementById('image-input-edit')?.files?.[0] || null;
    const existingImageUrl = document.getElementById('image-edit-preview')?.src || '';

    const ingredientsStr = ingredients
      .map(ing => `${ing.name} ${ing.amount}`.trim())
      .join(', ');

    const saveBtn = document.querySelector('#screen-edit .btn-save');
    if (saveBtn) saveBtn.disabled = true;

    const { error } = await Recipe.updateRecipe(
      recipeId,
      {
        title,
        ingredients: ingredientsStr,
        steps,
        memo,
        imageUrl: imageFile ? null : existingImageUrl
      },
      imageFile
    );

    if (saveBtn) saveBtn.disabled = false;

    if (error) {
      console.error('레시피 수정 실패:', error);
      this.showToast('수정에 실패했습니다');
      return;
    }

    window.editModalCallback = () => this.navigate('screen-detail');
    UI.openSaveCompleteModal();
  },

  // 내 정보 모달 열기
  openMyInfoModal() {
    const d = this._mypageData || {};
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val ?? '-';
    };
    set('myinfo-name', d.name);
    set('myinfo-email', d.email);
    set('myinfo-recipe-count', d.recipeCount ?? '-');
    set('myinfo-shared-count', d.sharedCount ?? '-');

    const modal = document.getElementById('modal-myinfo');
    if (modal) {
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
    }
  },

  closeMyInfoModal() {
    const modal = document.getElementById('modal-myinfo');
    if (modal) {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }
  },

  // 공유한 레시피 — 홈으로 이동 후 toast
  navigateToSharedRecipes() {
    this.navigate('screen-home');
    setTimeout(() => this.showToast('공유한 레시피를 확인해보세요.'), 300);
  },

  // 앱 이용 안내 모달 열기
  openAppGuideModal() {
    const modal = document.getElementById('modal-appguide');
    if (modal) {
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
    }
  },

  closeAppGuideModal() {
    const modal = document.getElementById('modal-appguide');
    if (modal) {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }
  },

  // Handle Logout
  async handleLogout() {
    const { error } = await Auth.signOut();
    if (error) {
      this.showToast('로그아웃에 실패했습니다');
      return;
    }
    // signOut() 내부에서 onAuthStateChange(SIGNED_OUT)가 먼저 실행돼
    // checkAuthState가 이미 onboarding으로 이동했으므로 toast만 제거
    this.screenHistory = [];
  },

  // Google Login
  async handleGoogleLogin() {
    const { error } = await Auth.signInWithGoogle();
    if (error) this.showToast('Google 로그인에 실패했습니다');
  },

  // Kakao Login
  async handleKakaoLogin() {
    const { error } = await Auth.signInWithKakao();
    if (error) this.showToast('Kakao 로그인에 실패했습니다');
  },

  // Render Mypage Screen with real user data
  async renderMypageScreen() {
    const user = Auth.getUser();
    if (!user) return;

    const { data: profile } = await Auth.getProfile(user.id);

    const name = profile?.nickname
      || user.user_metadata?.full_name
      || user.user_metadata?.name
      || user.email?.split('@')[0]
      || '사용자';
    const email = profile?.email || user.email || '';

    const nameEl = document.getElementById('mypage-name');
    const emailEl = document.getElementById('mypage-email');
    if (nameEl) nameEl.textContent = name;
    if (emailEl) emailEl.textContent = email;

    // 통계 조회
    const { data: recipes } = await supabaseClient
      .from('recipes')
      .select('id, is_shared')
      .eq('user_id', user.id);
    const recipeCount = recipes?.length ?? 0;
    const sharedCount = recipes?.filter(r => r.is_shared).length ?? 0;

    const recipeCountEl = document.getElementById('mypage-recipe-count');
    const sharedCountEl = document.getElementById('mypage-shared-count');
    if (recipeCountEl) recipeCountEl.textContent = recipeCount;
    if (sharedCountEl) sharedCountEl.textContent = sharedCount;

    // 모달에서 재사용할 수 있도록 보관
    this._mypageData = { name, email, recipeCount, sharedCount };

    // 프로필 아바타 이미지 적용
    const avatarUrl = profile?.avatar_url || user.user_metadata?.avatar_url || null;
    const avatarImg = document.getElementById('mypage-avatar-img');
    const placeholder = document.querySelector('.profile-avatar-placeholder');
    if (avatarImg) {
      if (avatarUrl) {
        avatarImg.src = avatarUrl;
        avatarImg.style.display = 'block';
        placeholder?.classList.remove('is-visible');
      } else {
        avatarImg.style.display = 'none';
        placeholder?.classList.add('is-visible');
      }
    }

    // 프로필 수정 배지 — 클릭 시 파일 선택 (중복 리스너 방지)
    const editBadge = document.getElementById('profile-edit-badge-btn');
    const profileInput = document.getElementById('profile-image-input');
    if (editBadge && profileInput) {
      // 배지와 input 모두 클론해서 누적 리스너 제거
      const newBadge = editBadge.cloneNode(true);
      editBadge.parentNode.replaceChild(newBadge, editBadge);

      const newInput = profileInput.cloneNode(true);
      profileInput.parentNode.replaceChild(newInput, profileInput);

      newBadge.addEventListener('click', () => newInput.click());

      newInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        await this.handleProfileImageUpload(file);
        e.target.value = '';
      });
    }
  },

  // Handle Profile Image Upload
  async handleProfileImageUpload(imageFile) {
    const user = Auth.getUser();
    if (!user) return;

    if (!imageFile.type.startsWith('image/')) {
      this.showToast('이미지 파일만 선택할 수 있습니다');
      return;
    }
    if (imageFile.size > 5 * 1024 * 1024) {
      this.showToast('파일 크기는 5MB 이하여야 합니다');
      return;
    }

    this.showToast('프로필 사진 업로드 중...');

    const ext = imageFile.name.split('.').pop().toLowerCase() || 'jpg';
    const timestamp = Date.now();
    const path = `${user.id}/avatars/profile_${timestamp}.${ext}`;

    const { error: uploadError } = await supabaseClient.storage
      .from('recipe-images')
      .upload(path, imageFile);

    if (uploadError) {
      console.error('[Profile] 업로드 실패 상세:', uploadError.message, uploadError.statusCode, uploadError);
      this.showToast(`사진 업로드에 실패했습니다: ${uploadError.message || uploadError.statusCode || '알 수 없는 오류'}`);
      return;
    }

    const { data: urlData } = supabaseClient.storage
      .from('recipe-images')
      .getPublicUrl(path);

    // 캐시 무력화를 위해 타임스탬프 쿼리 파라미터 추가
    const publicUrl = `${urlData.publicUrl}?t=${timestamp}`;

    const { error: updateError } = await Auth.updateProfile(user.id, {
      avatar_url: publicUrl
    });

    if (updateError) {
      console.error('[Profile] 프로필 업데이트 실패:', updateError);
      this.showToast('프로필 업데이트에 실패했습니다');
      return;
    }

    // 화면에 즉시 반영
    const avatarImg = document.getElementById('mypage-avatar-img');
    const placeholder = document.querySelector('.profile-avatar-placeholder');
    if (avatarImg) {
      avatarImg.src = publicUrl;
      avatarImg.style.display = 'block';
      placeholder?.classList.remove('is-visible');
    }

    this.showToast('프로필 사진이 업데이트되었습니다');
  }
};

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
