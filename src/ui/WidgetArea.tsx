import React, {useState} from 'react';
import {ScrollView, StyleSheet, View, useWindowDimensions} from 'react-native';
import LancherWidgetView from '../../specs/LancherWidgetViewNativeComponent';
import {launcher} from '../store/store';
import {useTheme} from '../theme';

/** Android widgets on the home screen, swipe sideways between them. */
export function WidgetArea() {
  const all = launcher.use(s => s.widgets);
  const widgets = all.filter(w => w.place !== 'panel');
  const {width} = useWindowDimensions();
  const t = useTheme();
  const [page, setPage] = useState(0);
  if (!widgets.length) {
    return null;
  }
  const w = width - 24;
  const current = widgets[Math.min(page, widgets.length - 1)];
  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{width: w, height: current.height}}
        onMomentumScrollEnd={e => setPage(Math.round(e.nativeEvent.contentOffset.x / w))}>
        {/* Each page takes the touch, so a tap here is not also one on the home screen. */}
        {widgets.map(wd => (
          <View key={wd.id} style={{width: w, height: wd.height}} onStartShouldSetResponder={() => true}>
            <LancherWidgetView widgetId={wd.id} style={{width: w, height: wd.height}} />
          </View>
        ))}
      </ScrollView>
      {widgets.length > 1 ? (
        <View style={styles.dots}>
          {widgets.map((wd, i) => (
            <View key={wd.id} style={[styles.dot, {backgroundColor: i === page ? t.homeText : t.homeTextDim, opacity: i === page ? 1 : 0.4}]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {marginTop: 18, alignItems: 'center'},
  dots: {flexDirection: 'row', marginTop: 8},
  dot: {width: 6, height: 6, borderRadius: 3, marginHorizontal: 3},
});
