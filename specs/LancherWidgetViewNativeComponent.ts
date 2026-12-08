import type {CodegenTypes, HostComponent, ViewProps} from 'react-native';
import {codegenNativeComponent} from 'react-native';

export interface NativeProps extends ViewProps {
  widgetId?: CodegenTypes.Int32;
}

export default codegenNativeComponent<NativeProps>(
  'LancherWidgetView',
) as HostComponent<NativeProps>;
