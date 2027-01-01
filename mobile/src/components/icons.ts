// The web's icons (lucide, as used in client/) kept as SVG files; drawn with expo-image and tinted.
import arrowLeft from '../../assets/icons/arrow-left.svg';
import ban from '../../assets/icons/ban.svg';
import check from '../../assets/icons/check.svg';
import chevronDown from '../../assets/icons/chevron-down.svg';
import chevronRight from '../../assets/icons/chevron-right.svg';
import circleMinus from '../../assets/icons/circle-minus.svg';
import copy from '../../assets/icons/copy.svg';
import eyeOff from '../../assets/icons/eye-off.svg';
import eye from '../../assets/icons/eye.svg';
import flag from '../../assets/icons/flag.svg';
import gamepadThin from '../../assets/icons/gamepad-thin.svg';
import gamepad from '../../assets/icons/gamepad.svg';
import gem from '../../assets/icons/gem.svg';
import gift from '../../assets/icons/gift.svg';
import mapPin from '../../assets/icons/map-pin.svg';
import mars from '../../assets/icons/mars.svg';
import message from '../../assets/icons/message.svg';
import moon from '../../assets/icons/moon.svg';
import more from '../../assets/icons/more.svg';
import pen from '../../assets/icons/pen.svg';
import play from '../../assets/icons/play.svg';
import plus from '../../assets/icons/plus.svg';
import rowBan from '../../assets/icons/row-ban.svg';
import rowBookmark from '../../assets/icons/row-bookmark.svg';
import rowChart from '../../assets/icons/row-chart.svg';
import rowFile from '../../assets/icons/row-file.svg';
import rowFlag from '../../assets/icons/row-flag.svg';
import rowGear from '../../assets/icons/row-gear.svg';
import rowHelp from '../../assets/icons/row-help.svg';
import rowUserPlus from '../../assets/icons/row-user-plus.svg';
import rowUsers from '../../assets/icons/row-users.svg';
import rowWallet from '../../assets/icons/row-wallet.svg';
import rowZap from '../../assets/icons/row-zap.svg';
import search from '../../assets/icons/search.svg';
import sliders from '../../assets/icons/sliders.svg';
import starLine from '../../assets/icons/star-line.svg';
import star from '../../assets/icons/star.svg';
import venus from '../../assets/icons/venus.svg';
import x from '../../assets/icons/x.svg';
export const icons = {
  'arrow-left': arrowLeft,
  'ban': ban,
  'check': check,
  'chevron-down': chevronDown,
  'chevron-right': chevronRight,
  'circle-minus': circleMinus,
  'copy': copy,
  'eye-off': eyeOff,
  'eye': eye,
  'flag': flag,
  'gamepad-thin': gamepadThin,
  'gamepad': gamepad,
  'gem': gem,
  'gift': gift,
  'map-pin': mapPin,
  'mars': mars,
  'message': message,
  'moon': moon,
  'more': more,
  'pen': pen,
  'play': play,
  'plus': plus,
  'row-ban': rowBan,
  'row-bookmark': rowBookmark,
  'row-chart': rowChart,
  'row-file': rowFile,
  'row-flag': rowFlag,
  'row-gear': rowGear,
  'row-help': rowHelp,
  'row-user-plus': rowUserPlus,
  'row-users': rowUsers,
  'row-wallet': rowWallet,
  'row-zap': rowZap,
  'search': search,
  'sliders': sliders,
  'star-line': starLine,
  'star': star,
  'venus': venus,
  'x': x,
} as const;
export type IconName = keyof typeof icons;
