/* Recipe — Recipe CRUD Management (Supabase) */

const CATEGORIES = ['전체', '한식', '양식', '디저트', '간단요리', '일식', '중식'];

// Storage bucket name
const RECIPE_BUCKET = 'recipe-images';

// 파일 크기 제한: 10MB
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

const Recipe = {
  // In-memory cache for sync access (renderShareScreen 등)
  _cache: {},

  // Normalize Supabase row → camelCase object
  _normalize(row) {
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      title: row.title,
      description: row.description,
      category: row.category,
      ingredients: row.ingredients || '',
      steps: (() => {
        try {
          const parsed = JSON.parse(row.steps);
          return Array.isArray(parsed) ? parsed : [row.steps];
        } catch {
          return row.steps ? [row.steps] : [];
        }
      })(),
      memo: row.memo,
      imageUrl: row.image_url,
      imagePath: row.image_path,
      isShared: row.is_shared,
      shareSlug: row.share_slug,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  },

  // Upload image to Supabase Storage
  // Returns { url, path } on success, null on failure
  async _uploadImage(imageFile) {
    if (!imageFile) return null;

    if (!imageFile.type.startsWith('image/')) {
      App.showToast('이미지 파일만 업로드할 수 있습니다');
      return null;
    }

    if (imageFile.size > MAX_IMAGE_SIZE) {
      App.showToast('파일 크기는 10MB 이하여야 합니다');
      return null;
    }

    const user = Auth.getUser();
    if (!user) {
      App.showToast('로그인이 필요합니다');
      return null;
    }

    const ext = imageFile.name.split('.').pop().toLowerCase() || 'jpg';
    const safeName = imageFile.name
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9가-힣._-]/g, '_')
      .substring(0, 50) || 'image';
    const path = `${user.id}/${Date.now()}-${safeName}.${ext}`;

    console.log('[Storage] 이미지 업로드 시작:', path);
    App.showToast('사진 업로드 중...');

    const { error } = await supabaseClient.storage
      .from(RECIPE_BUCKET)
      .upload(path, imageFile, { upsert: true });

    if (error) {
      console.error('[Storage] 업로드 실패:', error);
      const status = error.statusCode || error.status;
      if (error.message?.includes('Bucket not found') || status === 404) {
        App.showToast('Storage 버킷이 없습니다. Supabase에서 recipe-images 버킷을 생성해주세요');
      } else if (error.message?.includes('row-level security') || status === 403) {
        App.showToast('업로드 권한 없음. Supabase Storage > recipe-images 버킷의 RLS 정책을 확인해주세요');
      } else if (status === 401) {
        App.showToast('인증 오류. 다시 로그인해주세요');
      } else {
        App.showToast('사진 업로드 실패: ' + (error.message || '알 수 없는 오류'));
      }
      return null;
    }

    const { data } = supabaseClient.storage
      .from(RECIPE_BUCKET)
      .getPublicUrl(path);

    console.log('[Storage] 업로드 성공:', data.publicUrl);
    return { url: data.publicUrl, path };
  },

  // Get My Recipes
  async getMyRecipes(filter = 'all', query = '') {
    try {
      const user = Auth.getUser();
      if (!user) return { data: [], error: null };

      let req = supabaseClient
        .from('recipes')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (filter && filter !== 'all' && filter !== '전체') {
        req = req.eq('category', filter);
      }

      if (query) {
        req = req.or(`title.ilike.%${query}%,description.ilike.%${query}%`);
      }

      const { data, error } = await req;
      if (error) return { data: null, error };

      const normalized = (data || []).map(r => this._normalize(r));
      normalized.forEach(r => { this._cache[r.id] = r; });
      return { data: normalized, error: null };
    } catch (error) {
      console.error('Get recipes error:', error);
      return { data: null, error };
    }
  },

  // Get Recipe Detail
  async getRecipe(id) {
    try {
      const { data, error } = await supabaseClient
        .from('recipes')
        .select('*')
        .eq('id', id)
        .single();
      if (error) return { data: null, error };
      const normalized = this._normalize(data);
      this._cache[id] = normalized;
      return { data: normalized, error: null };
    } catch (error) {
      console.error('Get recipe error:', error);
      return { data: null, error };
    }
  },

  // Get Recipe (sync — from cache only, call after getRecipe)
  getRecipeSync(id) {
    const cached = this._cache[id];
    if (!cached) return { data: null, error: new Error('Recipe not in cache') };
    return { data: cached, error: null };
  },

  // Create Recipe
  async createRecipe(data, imageFile = null) {
    try {
      const user = Auth.getUser();
      if (!user) return { data: null, error: new Error('로그인이 필요합니다') };

      let imageUrl = null;
      let imagePath = null;
      if (imageFile) {
        const uploaded = await this._uploadImage(imageFile);
        if (uploaded) {
          imageUrl = uploaded.url;
          imagePath = uploaded.path;
        }
      }

      const share_slug = crypto.randomUUID().replace(/-/g, '').substring(0, 16);

      const row = {
        user_id: user.id,
        title: data.title,
        description: data.description || '',
        category: data.category || null,
        ingredients: data.ingredients || '',
        steps: JSON.stringify(Array.isArray(data.steps) ? data.steps : [data.steps]),
        memo: data.memo || '',
        image_url: imageUrl,
        image_path: imagePath,
        is_shared: false,
        share_slug
      };

      const { data: created, error } = await supabaseClient
        .from('recipes')
        .insert(row)
        .select()
        .single();

      if (error) return { data: null, error };
      const normalized = this._normalize(created);
      this._cache[normalized.id] = normalized;
      return { data: normalized, error: null };
    } catch (error) {
      console.error('Create recipe error:', error);
      return { data: null, error };
    }
  },

  // Update Recipe
  async updateRecipe(id, data, imageFile = null) {
    try {
      const user = Auth.getUser();
      if (!user) return { data: null, error: new Error('로그인이 필요합니다') };

      let imageUrl = data.imageUrl;
      const row = {
        title: data.title,
        description: data.description || '',
        category: data.category || null,
        ingredients: data.ingredients || '',
        steps: JSON.stringify(Array.isArray(data.steps) ? data.steps : [data.steps]),
        memo: data.memo || '',
        image_url: imageUrl
      };

      if (imageFile) {
        const uploaded = await this._uploadImage(imageFile);
        if (uploaded) {
          row.image_url = uploaded.url;
          row.image_path = uploaded.path;
        }
      }

      const { data: updated, error } = await supabaseClient
        .from('recipes')
        .update(row)
        .eq('id', id)
        .eq('user_id', user.id)
        .select()
        .single();

      if (error) return { data: null, error };
      const normalized = this._normalize(updated);
      this._cache[id] = normalized;
      return { data: normalized, error: null };
    } catch (error) {
      console.error('Update recipe error:', error);
      return { data: null, error };
    }
  },

  // Delete Recipe
  async deleteRecipe(id) {
    try {
      const user = Auth.getUser();
      if (!user) return { error: new Error('로그인이 필요합니다') };

      const { error } = await supabaseClient
        .from('recipes')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);

      if (!error) delete this._cache[id];
      return { error };
    } catch (error) {
      console.error('Delete recipe error:', error);
      return { error };
    }
  },

  // Confirm Delete Recipe (called from delete modal button)
  async confirmDelete(recipeId) {
    try {
      // Cache image_path before delete (cache is cleared on deleteRecipe)
      const imagePath = this._cache[recipeId]?.imagePath || null;

      const { error } = await this.deleteRecipe(recipeId);

      UI.closeDeleteModal();

      if (error) {
        console.error('Delete recipe error:', error);
        App.showToast('삭제에 실패했습니다');
        return;
      }

      // Remove image from Storage after successful DB delete
      if (imagePath) {
        const { error: storageError } = await supabaseClient.storage
          .from(RECIPE_BUCKET)
          .remove([imagePath]);
        if (storageError) {
          console.error('Storage delete error:', storageError);
        }
      }

      App.showToast('레시피가 삭제되었습니다');
      setTimeout(() => App.navigate('screen-home'), 500);
    } catch (error) {
      console.error('Delete error:', error);
      App.showToast('삭제에 실패했습니다');
    }
  },

  // Get Categories
  getCategories() {
    return CATEGORIES;
  },

  // Render Recipe Card
  renderCard(recipe) {
    const badgeHtml = recipe.isShared
      ? '<div class="recipe-card-badge shared">공유됨</div>'
      : '';

    const createdDate = new Date(recipe.createdAt).toLocaleDateString('ko-KR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).replace(/\./g, '');

    const cookTimeMeta = recipe.cookTime
      ? `<div class="recipe-card-meta"><span class="recipe-card-meta-icon">⏱</span><span>${recipe.cookTime}</span></div>`
      : '';

    const imgSrc = recipe.imageUrl || 'assets/images/Hero Image Section.jpg';

    return `<div class="recipe-card" data-recipe-id="${recipe.id}">
      <div class="recipe-card-image">
        <img src="${imgSrc}" alt="${recipe.title}" loading="lazy">
        ${badgeHtml}
      </div>
      <div class="recipe-card-content">
        <div class="recipe-card-header">
          <h3 class="recipe-card-title">${recipe.title}</h3>
          <div class="recipe-card-like" data-recipe-id="${recipe.id}">♡</div>
        </div>
        <p class="recipe-card-description">${recipe.description || ''}</p>
        <div class="recipe-card-footer">
          <span class="recipe-card-date">${createdDate}</span>
          ${cookTimeMeta}
        </div>
      </div>
    </div>`;
  },

  // Render Recipe List
  renderList(recipes) {
    if (!recipes || recipes.length === 0) {
      return `<div class="empty-state">
        <div class="empty-state-icon">🍳</div>
        <p class="empty-state-title">등록된 레시피가 없어요</p>
        <p class="empty-state-text">새 레시피를 등록해서<br>나만의 요리 기록을 시작해보세요</p>
      </div>`;
    }
    return recipes.map(r => this.renderCard(r)).join('');
  }
};
