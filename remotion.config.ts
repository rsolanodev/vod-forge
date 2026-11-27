import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.setPublicDir('./public');
Config.setEntryPoint('./src/remotion/index.ts');
Config.overrideWebpackConfig((currentConfiguration) => {
  return {
    ...currentConfiguration,
    resolve: {
      ...currentConfiguration.resolve,
      extensionAlias: {
        ...(currentConfiguration.resolve?.extensionAlias ?? {}),
        '.js': ['.ts', '.tsx', '.js'],
      },
    },
  };
});
