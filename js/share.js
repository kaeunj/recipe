/* Share — Recipe Sharing Functions */

const Share = {
  // ─── URL 생성 ─────────────────────────────────────────────────────────────

  // share_slug 우선, 없으면 recipe.id 사용
  // 구조: https://도메인/?slug={share_slug}
  buildShareUrl(recipe) {
    const identifier = recipe.shareSlug || recipe.id;
    const base = window.location.origin + window.location.pathname.replace(/\/$/, '');
    return `${base}?slug=${identifier}`;
  },

  // ─── is_shared 업데이트 ───────────────────────────────────────────────────

  // 레시피를 공유됨 상태로 표시 (이미 shared면 DB 왕복 생략)
  async markAsShared(recipeId) {
    try {
      const user = Auth.getUser();
      if (!user) return { error: new Error('로그인이 필요합니다') };

      // 이미 공유 상태면 DB 업데이트 생략
      if (Recipe._cache[recipeId]?.isShared) {
        return { data: Recipe._cache[recipeId], error: null };
      }

      const { data, error } = await supabaseClient
        .from('recipes')
        .update({ is_shared: true })
        .eq('id', recipeId)
        .eq('user_id', user.id)
        .select()
        .single();

      if (!error) {
        // 인메모리 캐시 동기화
        if (Recipe._cache[recipeId]) {
          Recipe._cache[recipeId].isShared = true;
        }
        // 홈 화면 카드 뱃지 즉시 갱신
        Share._updateHomeCardBadge(recipeId);
      }
      return { data, error };
    } catch (error) {
      console.error('Mark as shared error:', error);
      return { error };
    }
  },

  // 홈 화면 카드의 공유 뱃지 즉시 갱신
  _updateHomeCardBadge(recipeId) {
    const card = document.querySelector(`.recipe-card[data-recipe-id="${recipeId}"]`);
    if (!card) return;
    const imageDiv = card.querySelector('.recipe-card-image');
    if (!imageDiv) return;
    let badge = imageDiv.querySelector('.recipe-card-badge');
    if (badge) {
      badge.textContent = '공유됨';
      badge.className = 'recipe-card-badge shared';
    } else {
      imageDiv.insertAdjacentHTML(
        'beforeend',
        '<div class="recipe-card-badge shared">공유됨</div>'
      );
    }
  },

  // ─── 공유 방법별 함수 ──────────────────────────────────────────────────────

  // 링크 복사 + is_shared 업데이트
  async copyLink(recipeId) {
    try {
      let recipe = Recipe.getRecipeSync(recipeId).data;
      if (!recipe) {
        const { data } = await Recipe.getRecipe(recipeId);
        recipe = data;
      }
      if (!recipe) {
        App.showToast('레시피를 찾을 수 없습니다.');
        return { error: new Error('Recipe not found') };
      }

      const url = this.buildShareUrl(recipe);

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        // Clipboard API 미지원 환경 fallback
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }

      // 복사 성공 → is_shared 업데이트 (실패해도 복사 결과에 영향 없음)
      this.markAsShared(recipeId);

      App.showToast('링크가 복사되었습니다!');
      return { error: null };
    } catch (error) {
      console.error('Copy link error:', error);
      App.showToast('링크 복사에 실패했습니다.');
      return { error };
    }
  },

  // Web Share API + is_shared 업데이트
  async webShare(recipeId) {
    try {
      if (!navigator.share) {
        App.showToast('이 브라우저에서는 기타 공유를 지원하지 않습니다.');
        return { error: new Error('Web Share API not supported') };
      }

      let recipe = Recipe.getRecipeSync(recipeId).data;
      if (!recipe) {
        const { data } = await Recipe.getRecipe(recipeId);
        recipe = data;
      }
      if (!recipe) {
        App.showToast('레시피를 찾을 수 없습니다.');
        return { error: new Error('Recipe not found') };
      }

      const url = this.buildShareUrl(recipe);

      await navigator.share({
        title: recipe.title,
        text: recipe.description || '',
        url
      });

      // 공유 시트에서 실제로 전송 완료 → is_shared 업데이트
      await this.markAsShared(recipeId);
      App.showToast('공유했습니다!');
      return { error: null };
    } catch (error) {
      if (error.name === 'AbortError') {
        // 사용자가 공유 취소 — toast 없음
        console.log('Share cancelled by user');
      } else {
        console.error('Share error:', error);
        App.showToast('공유에 실패했습니다.');
      }
      return { error };
    }
  },

  // SMS 문자 공유 + is_shared 업데이트
  async smsShare(recipeId) {
    try {
      let recipe = Recipe.getRecipeSync(recipeId).data;
      if (!recipe) {
        const { data } = await Recipe.getRecipe(recipeId);
        recipe = data;
      }
      if (!recipe) {
        App.showToast('레시피를 찾을 수 없습니다.');
        return { error: new Error('Recipe not found') };
      }

      const url = this.buildShareUrl(recipe);
      const message = `[My Recipe Book] ${recipe.title}${recipe.description ? '\n' + recipe.description : ''}\n${url}`;
      window.location.href = `sms:?body=${encodeURIComponent(message)}`;

      // SMS 앱이 열리는 시점 = 공유 의도 확정 → is_shared 업데이트
      await this.markAsShared(recipeId);
      return { error: null };
    } catch (error) {
      console.error('SMS share error:', error);
      App.showToast('문자 공유에 실패했습니다.');
      return { error };
    }
  },

  // 카카오 공유
  // SDK가 로드되어 있으면 실제 공유, 없으면 준비 중 안내
  async kakaoShare(recipeId) {
    if (typeof window.Kakao === 'undefined' || !window.Kakao?.Share) {
      App.showToast('카카오 공유 기능은 준비 중입니다.');
      return { error: new Error('Kakao SDK not loaded') };
    }

    try {
      let recipe = Recipe.getRecipeSync(recipeId).data;
      if (!recipe) {
        const { data } = await Recipe.getRecipe(recipeId);
        recipe = data;
      }
      if (!recipe) {
        App.showToast('레시피를 찾을 수 없습니다.');
        return { error: new Error('Recipe not found') };
      }

      const url = this.buildShareUrl(recipe);

      window.Kakao.Share.sendDefault({
        objectType: 'feed',
        content: {
          title: recipe.title,
          description: recipe.description || '',
          imageUrl: recipe.imageUrl || '',
          link: { mobileWebUrl: url, webUrl: url }
        },
        buttons: [
          {
            title: '레시피 보기',
            link: { mobileWebUrl: url, webUrl: url }
          }
        ]
      });

      await this.markAsShared(recipeId);
      App.showToast('카카오톡으로 공유했습니다!');
      return { error: null };
    } catch (error) {
      console.error('Kakao share error:', error);
      App.showToast('카카오 공유에 실패했습니다.');
      return { error };
    }
  }
};
