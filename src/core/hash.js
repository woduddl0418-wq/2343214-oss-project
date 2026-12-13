'use strict';

/**
 * FNV-1a 32bit 해시. 동일 입력에 항상 같은 값을 반환하므로
 * 사용자 버킷 할당(롤아웃 %, A/B variant)의 일관성을 보장한다.
 */
function fnv1a(input) {
  let hash = 0x811c9dc5;
  const text = String(input);
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** 0 이상 100 미만의 버킷 번호 (0.01 단위) */
function bucket(...parts) {
  return (fnv1a(parts.join(':')) % 10000) / 100;
}

module.exports = { fnv1a, bucket };
