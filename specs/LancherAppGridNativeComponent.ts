import type {CodegenTypes, HostComponent, ViewProps} from 'react-native';
import {codegenNativeComponent} from 'react-native';

type AppEvent = Readonly<{key: string}>;

/**
 * The app drawer's grid, drawn natively. The strings are JSON: `apps` is every app A to Z,
 * `order` the indexes of the ones to show, `gridStyle` sizes and colours, `badges` counts by
 * package. A new `resetToken` goes back to the top and to the usual order.
 */
export interface NativeProps extends ViewProps {
  apps?: string;
  order?: string;
  gridStyle?: string;
  badges?: string;
  resetToken?: CodegenTypes.WithDefault<CodegenTypes.Int32, 0>;
  onAppPress?: CodegenTypes.DirectEventHandler<AppEvent>;
  onAppLongPress?: CodegenTypes.DirectEventHandler<AppEvent>;
}

export default codegenNativeComponent<NativeProps>('LancherAppGrid') as HostComponent<NativeProps>;
