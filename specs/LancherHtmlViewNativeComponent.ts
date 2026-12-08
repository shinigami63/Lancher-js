import type {CodegenTypes, HostComponent, ViewProps} from 'react-native';
import {codegenNativeComponent} from 'react-native';

type WidgetMessage = Readonly<{message: string}>;

/** One custom HTML widget. `feed` is JSON with the live values pushed into the page. */
export interface NativeProps extends ViewProps {
  html?: string;
  feed?: string;
  onWidgetMessage?: CodegenTypes.DirectEventHandler<WidgetMessage>;
}

export default codegenNativeComponent<NativeProps>('LancherHtmlView') as HostComponent<NativeProps>;
