import type {CodegenTypes, HostComponent, ViewProps} from 'react-native';
import {codegenNativeComponent} from 'react-native';

/** dy: how far the finger moved down (dp). vy: speed when let go (dp per ms, down is positive). */
type PullEvent = Readonly<{dy: CodegenTypes.Double; vy: CodegenTypes.Double}>;

/**
 * A container that notices a downward swipe when nothing under the finger can scroll up, and
 * takes it before a scroll view inside it would. Used for "swipe down to close" on the drawer.
 */
export interface NativeProps extends ViewProps {
  pullEnabled?: CodegenTypes.WithDefault<boolean, true>;
  /** Swipes that start this close to the right edge (dp) are left alone (the letter bar). */
  ignoreRight?: CodegenTypes.WithDefault<CodegenTypes.Float, 0>;
  /** Also notice a sideways swipe. In its event dy holds the distance across (right is positive). */
  swipeEnabled?: CodegenTypes.WithDefault<boolean, false>;
  onSwipe?: CodegenTypes.DirectEventHandler<PullEvent>;
  onPull?: CodegenTypes.DirectEventHandler<PullEvent>;
  onPullEnd?: CodegenTypes.DirectEventHandler<PullEvent>;
}

export default codegenNativeComponent<NativeProps>('LancherPullView') as HostComponent<NativeProps>;
