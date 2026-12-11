




import { useState, useEffect, useRef, useCallback } from 'react';
import { Post } from '@shared/types';


import { businessApi, type AuthUser, type CompanionProfile } from '../../services/businessApi';

import { type View } from '../../router/routes';



export function createEmptyApplicationDraft() {
  return {
    gameId: '',
    rank: '',
    mainPosition: '',
    server: '',
    platform: '',
    style: '',
    intro: '',
    screenshots: [] as string[],
    voiceUrl: '',
    coverUrl: '',
    coverIntro: '',
    serviceName: '',
    price: 0,
    unit: 'Game',
    promotion: {
      type: 'NONE' as 'NONE' | 'FIRST_ORDER_DISCOUNT' | 'DISCOUNT' | 'BUY_X_GET_Y',
      value: 0,
      buyX: 0,
      getY: 0,
      limitType: 'NONE' as 'NONE' | 'TIME' | 'QUANTITY',
      limitValue: 0
    }
  };
}

/** Gifts, coins and withdrawal form, the user role, and the companion application status and draft. */
export function useWalletAndApplication({ authToken, authUser, currentView, selectedPost }: {
  authToken: string;
  authUser: AuthUser;
  currentView: View;
  selectedPost: Post;
}) {
  const [showGiftPanel, setShowGiftPanel] = useState(false);
  const [selectedGiftId, setSelectedGiftId] = useState<number | null>(0);
  const [giftQuantity, setGiftQuantity] = useState(1);
  const [showQuantitySelector, setShowQuantitySelector] = useState(false);
  const [userCoins, setUserCoins] = useState(0);
  const [userDiamonds, setUserDiamonds] = useState(0);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [withdrawSubmitting, setWithdrawSubmitting] = useState(false);
  const [userRole, setUserRole] = useState<'USER' | 'PLAYER'>('USER');
  const [isPlayerOnline, setIsPlayerOnline] = useState(true);
  const [playerApplicationStatus, setPlayerApplicationStatus] = useState<'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED'>('NONE');
  const [myCompanion, setMyCompanion] = useState<CompanionProfile | null>(null);
  const [myCompanionError, setMyCompanionError] = useState(false);
  const [myCompanionLoading, setMyCompanionLoading] = useState(false);
  const [companionStatusRefresh, setCompanionStatusRefresh] = useState(0);
  const recordCompanionApplication = useCallback((record: CompanionProfile | null) => {
    setMyCompanion(record);
    setPlayerApplicationStatus(record?.status === 'PENDING_REVIEW' ? 'PENDING' : record?.status ?? 'NONE');
    if (record?.status === 'APPROVED') setUserRole('PLAYER');
  }, []);
  useEffect(() => {
    let active = true;
    setMyCompanionError(false);
    if (!authToken) {
      recordCompanionApplication(null);
      setUserRole('USER');
      setMyCompanionLoading(false);
      return;
    }
    if (authUser?.role === 'PLAYER') setUserRole('PLAYER');
    setMyCompanionLoading(true);
    businessApi.getMyCompanion(authToken)
      .then(record => { if (active) recordCompanionApplication(record); })
      .catch(() => { if (active) setMyCompanionError(true); })
      .finally(() => { if (active) setMyCompanionLoading(false); });
    return () => { active = false; };
  }, [authToken, authUser?.role, currentView, companionStatusRefresh, recordCompanionApplication]);
  const [playerApplicationStep, setPlayerApplicationStep] = useState(1);
  const [playerApplicationData, setPlayerApplicationData] = useState(createEmptyApplicationDraft);
  const [applyGameSearchQuery, setApplyGameSearchQuery] = useState('');
  const [showApplySelectionModal, setShowApplySelectionModal] = useState<{
    show: boolean;
    type: 'RANK' | 'MAIN' | 'SERVER' | 'PLATFORM' | 'NONE';
    options: string[];
    title: string;
  }>({
    show: false,
    type: 'NONE',
    options: [],
    title: ''
  });
  const [showGameSelectorModal, setShowGameSelectorModal] = useState(false);
  const [focusCommentInput, setFocusCommentInput] = useState(false);
  const commentInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (currentView === 'POST_DETAIL' && focusCommentInput && commentInputRef.current) {
      commentInputRef.current.focus();
    }
  }, [currentView, focusCommentInput, selectedPost?.id]);

  return {
    applyGameSearchQuery,
    commentInputRef,
    focusCommentInput,
    giftQuantity,
    isPlayerOnline,
    myCompanion,
    myCompanionError,
    myCompanionLoading,
    playerApplicationData,
    playerApplicationStatus,
    playerApplicationStep,
    recordCompanionApplication,
    selectedGiftId,
    setApplyGameSearchQuery,
    setCompanionStatusRefresh,
    setFocusCommentInput,
    setGiftQuantity,
    setIsPlayerOnline,
    setPlayerApplicationData,
    setPlayerApplicationStatus,
    setPlayerApplicationStep,
    setSelectedGiftId,
    setShowApplySelectionModal,
    setShowGameSelectorModal,
    setShowGiftPanel,
    setShowQuantitySelector,
    setUserCoins,
    setUserDiamonds,
    setUserRole,
    setWithdrawAddress,
    setWithdrawAmount,
    setWithdrawSubmitting,
    showApplySelectionModal,
    showGameSelectorModal,
    showGiftPanel,
    showQuantitySelector,
    userCoins,
    userDiamonds,
    userRole,
    withdrawAddress,
    withdrawAmount,
    withdrawSubmitting,
  };
}
