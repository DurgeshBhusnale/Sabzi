import { Image, View } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { ItemArt } from '../../ui';
import { publicUrl } from '../../lib/storage';

/** Item picture: the uploaded image when there is one, else the produce art (or initial letter) for the name. */
export function ProductImage({ name, path, size, muted = false }: { name: string; path: string | null; size: number; muted?: boolean }) {
  const t = useTheme();
  const uri = path ? publicUrl('item-images', path) : null;
  if (uri) {
    return (
      <View style={{ width: size, height: size, borderRadius: t.radius.tile, backgroundColor: t.colors.surface2, overflow: 'hidden', opacity: muted ? 0.6 : 1 }}>
        <Image source={{ uri }} resizeMode="cover" accessible={false} style={{ width: size, height: size }} testID="item-image" />
      </View>
    );
  }
  return <ItemArt name={name} size={size} muted={muted} />;
}
