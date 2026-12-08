import type {CodegenTypes, HostComponent, ViewProps} from 'react-native';
import {codegenNativeComponent} from 'react-native';

/** The letter under the finger, or '' once it lifts. */
type ScrubEvent = Readonly<{letter: string}>;

/** The A–Z letters of the drawer. They steer the app grid directly, on the native side. */
export interface NativeProps extends ViewProps {
  /** JSON: the letters, where they are centred and their colours. */
  strip?: string;
  shown?: CodegenTypes.WithDefault<boolean, true>;
  onScrubStart?: CodegenTypes.DirectEventHandler<ScrubEvent>;
  onScrub?: CodegenTypes.DirectEventHandler<ScrubEvent>;
}

export default codegenNativeComponent<NativeProps>('LancherAzStrip') as HostComponent<NativeProps>;
