/* Supabase — Client Initialization */

// ============================================================
// SUPABASE_URL      → 대시보드 > Settings > API > Project URL
//   ⚠️ 끝에 /rest/v1/ 등을 붙이지 마세요. 도메인만 입력합니다.
//   예) 'https://abcdefgh.supabase.co'
//
// SUPABASE_ANON_KEY → 대시보드 > Settings > API > anon (Publishable key)
//
// ⚠️ secret key(sb_secret_...)는 절대 여기에 넣지 마세요.
// ============================================================
const SUPABASE_URL      = 'https://bzoizrugjxtkfmnsujpz.supabase.co';  // /rest/v1/ 제거
const SUPABASE_ANON_KEY = 'sb_publishable_mwup3sT53XyyHUGxZYeJwQ_G6tYnA2y';

const { createClient } = supabase;
const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// 다른 JS 파일에서 window.supabaseClient 로도 접근 가능하게 전역 노출
window.supabaseClient = supabaseClient;

// ============================================================
// 브라우저 콘솔에서 연결 테스트
// 사용법: 개발자 도구(F12) → Console → checkSupabaseConnection() 입력 후 Enter
//         Storage 버킷 확인: checkStorageSetup()
// ============================================================
window.checkStorageSetup = async function () {
  try {
    const { data, error } = await supabaseClient.storage.listBuckets();
    if (error) {
      console.error('[Storage] 버킷 목록 조회 실패:', error.message);
      return;
    }
    const names = (data || []).map(b => b.name);
    console.log('[Storage] 버킷 목록:', names);
    if (names.includes('recipe-images')) {
      console.log('[Storage] recipe-images 버킷 존재 ✅');
      console.log('[Storage] 버킷 상세:', data.find(b => b.name === 'recipe-images'));
    } else {
      console.error('[Storage] recipe-images 버킷 없음 ❌');
      console.log('해결: Supabase 대시보드 > Storage > New bucket > 이름: recipe-images, Public 체크');
    }
  } catch (e) {
    console.error('[Storage] 오류:', e.message);
  }
};

window.checkSupabaseConnection = async function () {
  try {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      console.error('[Supabase] 연결 실패 ❌', error.message);
      if (typeof App !== 'undefined') App.showToast('Supabase 연결 실패: ' + error.message);
      return false;
    }

    const loginStatus = data?.session ? '로그인 상태' : '비로그인 상태';
    console.log(`[Supabase] 연결 성공 ✅  (${loginStatus})`);
    console.log('[Supabase] Project URL:', SUPABASE_URL);
    if (typeof App !== 'undefined') App.showToast('Supabase 연결 성공!');
    return true;
  } catch (e) {
    console.error('[Supabase] 연결 오류 ❌', e.message);
    if (typeof App !== 'undefined') App.showToast('Supabase 연결 오류');
    return false;
  }
};
