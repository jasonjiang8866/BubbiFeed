export const palettes = {
  classic: {
    light: {
      background: '#FFF9F6', card: '#FFFFFF', backgroundElement: '#F4EAE6', backgroundSelected: '#E8D5CD', cardBorder: '#DCC7BD',
      text: '#2D3142', textSecondary: '#5C5361', onAccent: '#282125',
      primary: '#FF9B85', primaryInk: '#803B2B', breast: '#F7A8B8', breastInk: '#812D4B',
      bottle: '#8CD1CA', bottleInk: '#24564F', solid: '#FFD97D', solidInk: '#664700',
      lavender: '#C5A3FF', success: '#517128',
    },
    dark: {
      background: '#1F1916', card: '#29201C', backgroundElement: '#2E2420', backgroundSelected: '#3E302A', cardBorder: '#59463D',
      text: '#FFF4EE', textSecondary: '#CFBFB6', onAccent: '#241B1C',
      primary: '#FFA591', primaryInk: '#FFB4A3', breast: '#FA7B93', breastInk: '#FFA9BC',
      bottle: '#5EBDB2', bottleInk: '#95DED4', solid: '#FFCC4D', solidInk: '#FFDA83',
      lavender: '#A87EFF', success: '#ABD782',
    },
  },
  nyonya: {
    light: {
      background: '#F8F6EB', card: '#FFFCF1', backgroundElement: '#E7EFE6', backgroundSelected: '#CDE1D6', cardBorder: '#AEC8BA',
      text: '#143D36', textSecondary: '#415E54', onAccent: '#172D27',
      primary: '#74C6AB', primaryInk: '#155548', breast: '#EDA7B0', breastInk: '#772D45',
      bottle: '#8CCFCC', bottleInk: '#145654', solid: '#EDC16B', solidInk: '#65440F',
      lavender: '#B8ABD0', success: '#35684E',
    },
    dark: {
      background: '#102923', card: '#19332D', backgroundElement: '#203B34', backgroundSelected: '#2D4A41', cardBorder: '#45645A',
      text: '#F5F1DF', textSecondary: '#C0D1C2', onAccent: '#142921',
      primary: '#82CDB0', primaryInk: '#AEEDD0', breast: '#DB93A3', breastInk: '#FAC2CF',
      bottle: '#78C4C1', bottleInk: '#AAE2DE', solid: '#DFB66C', solidInk: '#F5D59A',
      lavender: '#C2ABD7', success: '#A3D7A6',
    },
  },
} as const;

export type ThemeStyle = keyof typeof palettes;
export type ColorMode = 'system' | 'light' | 'dark';
export type ThemeColor = keyof typeof palettes.classic.light;
