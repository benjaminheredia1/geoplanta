import { Platform } from 'react-native';
const vistaBlue = "#88D8B0";
const bittersweet = '#FF6E61';
export const styles_home = {
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F4F8F7',
  },
  content: {
    padding: 32,
    alignItems: 'center',
    width: '100%',
  },
  iconContainer: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: `${vistaBlue}33`, 
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    textAlign: 'center',
    color: '#2d5a3d',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 16,
    textAlign: 'center',
    color: '#666',
    marginBottom: 40,
    lineHeight: 24,
  },
  button: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 16,
    backgroundColor: bittersweet,
    borderRadius: 16,
    ...Platform.select({
      ios: {
        shadowColor: bittersweet,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.4,
        shadowRadius: 8,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  buttonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
};

export default styles_home;
